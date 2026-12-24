const crypto = require("node:crypto");
const { promisify } = require("node:util");
const EmailToken = require("../models/EmailToken");
const User = require("../models/User");
const UserSession = require("../models/UserSession");
const { sendAccountNotice, sendPasswordResetEmail } = require("./email");

const scrypt = promisify(crypto.scrypt);
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_TTL_MS = 60 * 60 * 1000;
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(32).toString("base64"));

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
}

async function verifyPassword(password, encodedHash) {
  if (typeof password !== "string" || password.length === 0 || password.length > 128) return false;
  const [algorithm, saltHex, keyHex] = encodedHash.split("$");
  if (algorithm !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function issueEmailToken(user, purpose) {
  const token = crypto.randomBytes(32).toString("base64url");
  await EmailToken.create({
    userId: user._id,
    tokenHash: hashToken(token),
    purpose,
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
  });
  return token;
}

async function createSession(user) {
  const token = crypto.randomBytes(32).toString("base64url");
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await UserSession.create({
    userId: user._id,
    tokenHash: hashToken(token),
    csrfToken,
    expiresAt,
  });
  return { token, csrfToken, expiresAt };
}

function sessionCookieOptions(isProduction, expiresAt) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/api",
    expires: expiresAt,
  };
}

function clearSessionCookieOptions(isProduction) {
  return { httpOnly: true, secure: isProduction, sameSite: "lax", path: "/api" };
}

function serializeUser(user) {
  return {
    id: user._id.toString(),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}

module.exports = {
  SESSION_TTL_MS,
  TOKEN_TTL_MS,
  clearSessionCookieOptions,
  createSession,
  DUMMY_PASSWORD_HASH,
  hashPassword,
  hashToken,
  issueEmailToken,
  serializeUser,
  sessionCookieOptions,
  verifyPassword,
  sendPasswordResetEmail,
  sendAccountNotice,
};
