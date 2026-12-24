const crypto = require("node:crypto");
const User = require("../models/User");
const UserSession = require("../models/UserSession");
const { hashToken } = require("../services/auth");

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) {
      try {
        return decodeURIComponent(valueParts.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function loadSession(req, _res, next) {
  const token = readCookie(req, "shareplate_session");
  if (!token) return next();

  UserSession.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } })
    .then(async (session) => {
      if (!session) return;
      const user = await User.findOne({ _id: session.userId, deletingAt: null });
      if (!user) return;
      req.user = user;
      req.userSession = session;
    })
    .then(() => next())
    .catch(next);
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Sign in to continue" });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have permission to perform this action" });
    }
    next();
  };
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function requireCsrf(req, res, next) {
  const allowedOrigins = req.app.locals.config.allowedOrigins;
  const origin = req.get("origin");
  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ error: "Request origin is not allowed" });
  }
  if (req.user && !safeEqual(req.get("x-csrf-token"), req.userSession?.csrfToken)) {
    return res.status(403).json({ error: "Invalid or missing CSRF token" });
  }
  next();
}

module.exports = { loadSession, requireAuth, requireCsrf, requireRole };
