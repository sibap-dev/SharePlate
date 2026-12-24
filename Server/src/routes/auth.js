const express = require("express");
const Claim = require("../models/Claim");
const EmailToken = require("../models/EmailToken");
const Listing = require("../models/Listing");
const Report = require("../models/Report");
const User = require("../models/User");
const UserSession = require("../models/UserSession");
const { loadSession, requireAuth, requireCsrf } = require("../middleware/auth");
const {
  clearSessionCookieOptions,
  createSession,
  DUMMY_PASSWORD_HASH,
  hashPassword,
  hashToken,
  issueEmailToken,
  serializeUser,
  sessionCookieOptions,
  verifyPassword,
  sendAccountNotice,
  sendPasswordResetEmail,
} = require("../services/auth");
const { createRateLimiter } = require("../middleware/security");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const genericAccountMessage = "If the account can be processed, instructions will be sent by email.";
const registrationMessage = "Registration request received. You can now try signing in.";

router.use(loadSession);
router.use(createRateLimiter({
  windowMs: process.env.NODE_ENV === "test" ? 60 * 1000 : 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 1000 : 30,
}));

function isValidPassword(password) {
  return typeof password === "string" && password.length >= 12 && password.length <= 128;
}

function sessionCookie(req, res, session) {
  res.cookie(
    "shareplate_session",
    session.token,
    sessionCookieOptions(req.app.locals.config.isProduction, session.expiresAt)
  );
}

router.post(
  "/register",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const { email, password, displayName } = req.body || {};
    if (
      typeof email !== "string" ||
      !emailPattern.test(email.trim()) ||
      email.length > 254 ||
      typeof displayName !== "string" ||
      !displayName.trim() ||
      displayName.trim().length > 80 ||
      !isValidPassword(password)
    ) {
      return res.status(400).json({
        error: "Provide a valid email, display name, and password of 12 to 128 characters",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await hashPassword(password);
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(202).json({ message: registrationMessage });
    }

    let user;
    try {
      user = await User.create({
        email: normalizedEmail,
        displayName: displayName.trim(),
        passwordHash,
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(202).json({ message: registrationMessage });
      }
      throw error;
    }

    return res.status(202).json({ message: registrationMessage });
  })
);

router.post(
  "/login",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    const user = email && typeof password === "string" && password.length <= 128
      ? await User.findOne({ email }).select("+passwordHash")
      : null;
    const passwordHash = user ? user.passwordHash : await DUMMY_PASSWORD_HASH;
    const passwordMatches = typeof password === "string"
      ? await verifyPassword(password, passwordHash)
      : false;
    if (!user || !passwordMatches) {
      return res.status(401).json({ error: "Email or password is incorrect" });
    }

    if (req.userSession) await UserSession.deleteOne({ _id: req.userSession._id });
    const session = await createSession(user);
    sessionCookie(req, res, session);
    return res.json({ user: serializeUser(user), csrfToken: session.csrfToken });
  })
);

router.get("/me", (req, res) => {
  if (!req.user) return res.json({ user: null, csrfToken: null });
  return res.json({ user: serializeUser(req.user), csrfToken: req.userSession.csrfToken });
});

router.post(
  "/logout",
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (req.userSession) await UserSession.deleteOne({ _id: req.userSession._id });
    res.clearCookie("shareplate_session", clearSessionCookieOptions(req.app.locals.config.isProduction));
    return res.json({ message: "Signed out" });
  })
);

router.post(
  "/request-password-reset",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!emailPattern.test(email) || email.length > 254) {
      return res.status(400).json({ error: "Provide a valid email address" });
    }

    const user = await User.findOne({ email });
    if (user) {
      await EmailToken.deleteMany({ userId: user._id, purpose: "reset-password" });
      const token = await issueEmailToken(user, "reset-password");
      try {
        await sendPasswordResetEmail(user, token);
      } catch (error) {
        await EmailToken.deleteOne({ userId: user._id, purpose: "reset-password", tokenHash: hashToken(token) });
        throw error;
      }
    } else {
      await sendAccountNotice({ email }, "password-reset");
    }
    return res.status(202).json({ message: genericAccountMessage });
  })
);

router.post(
  "/reset-password",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const token = req.body?.token;
    const password = req.body?.password;
    if (typeof token !== "string" || token.length > 128 || !isValidPassword(password)) {
      return res.status(400).json({ error: "Provide a valid reset token and a password of 12 to 128 characters" });
    }

    const emailToken = await EmailToken.findOneAndDelete({
      tokenHash: hashToken(token),
      purpose: "reset-password",
      expiresAt: { $gt: new Date() },
    });
    if (!emailToken) return res.status(400).json({ error: "Password reset link is invalid or expired" });

    const user = await User.findById(emailToken.userId);
    if (!user) return res.status(400).json({ error: "Password reset link is invalid or expired" });

    user.passwordHash = await hashPassword(password);
    await user.save();
    await Promise.all([
      EmailToken.deleteMany({ userId: user._id }),
      UserSession.deleteMany({ userId: user._id }),
    ]);
    res.clearCookie("shareplate_session", clearSessionCookieOptions(req.app.locals.config.isProduction));
    return res.json({ message: "Password updated. Sign in with your new password." });
  })
);

router.delete(
  "/account",
  requireCsrf,
  requireAuth,
  asyncHandler(async (req, res) => {
    const deletingUser = await User.findOneAndUpdate(
      { _id: req.user._id, deletingAt: null },
      { $set: { deletingAt: new Date() } },
      { new: true }
    );
    if (!deletingUser) return res.status(401).json({ error: "Account is already being deleted" });

    const [ownedListingIds, acceptedClaims] = await Promise.all([
      Listing.distinct("_id", { ownerId: req.user._id }),
      Claim.find({ claimantId: req.user._id, status: "accepted" }).select("_id listingId"),
    ]);
    await Promise.all(acceptedClaims.map((claim) =>
      Listing.updateOne(
        { _id: claim.listingId, acceptedClaimId: claim._id, status: "Claimed" },
        { $set: { status: "Available" }, $unset: { acceptedClaimId: 1 } }
      )
    ));
    await Listing.deleteMany({ ownerId: req.user._id });
    await Promise.all([
      Claim.deleteMany({
        $or: [
          { claimantId: req.user._id },
          { listingId: { $in: ownedListingIds } },
        ],
      }),
      Report.deleteMany({ reporterId: req.user._id }),
      EmailToken.deleteMany({ userId: req.user._id }),
      UserSession.deleteMany({ userId: req.user._id }),
      User.deleteOne({ _id: req.user._id }),
    ]);
    res.clearCookie("shareplate_session", clearSessionCookieOptions(req.app.locals.config.isProduction));
    return res.status(204).end();
  })
);

module.exports = router;
