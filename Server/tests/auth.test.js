const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const EmailToken = require("../src/models/EmailToken");
const Listing = require("../src/models/Listing");
const User = require("../src/models/User");
const UserSession = require("../src/models/UserSession");

jest.mock("../src/services/email", () => ({
  sendAccountNotice: jest.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
}));

const { sendAccountNotice, sendPasswordResetEmail } = require("../src/services/email");
const { app } = require("../src/server");

let mongoServer;

async function registerAccount(email = "person@example.com") {
  const password = "correct horse battery";
  await request(app)
    .post("/api/auth/register")
    .send({ email, displayName: "Local Neighbor", password })
    .expect(202);

  expect(await EmailToken.countDocuments({})).toBe(0);
  return { email, password };
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 600000);

beforeEach(() => {
  sendPasswordResetEmail.mockClear();
  sendAccountNotice.mockClear();
});

afterEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Listing.deleteMany({}),
    EmailToken.deleteMany({}),
    UserSession.deleteMany({}),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe("email/password accounts", () => {
  test("registers without email verification, creates a secure session, and protects account deletion with CSRF", async () => {
    const email = "neighbor@example.com";
    const password = "correct horse battery";

    await request(app)
      .post("/api/auth/register")
      .send({ email, displayName: "Neighbor", password })
      .expect(202);

    const agent = request.agent(app);
    const login = await agent.post("/api/auth/login").send({ email, password }).expect(200);
    expect(login.body.user).toMatchObject({ email, displayName: "Neighbor", emailVerified: false });
    expect(await EmailToken.countDocuments({})).toBe(0);
    expect(login.body.csrfToken).toBeTruthy();
    expect(login.headers["set-cookie"][0]).toMatch(/HttpOnly/i);
    expect(login.headers["set-cookie"][0]).toMatch(/SameSite=Lax/i);
    expect((await agent.get("/api/auth/me").expect(200)).body.user.email).toBe(email);
    const user = await User.findOne({ email });
    await Listing.create({
      title: "Shared bread",
      description: "Fresh bread",
      category: "Bakery",
      quantity: 1,
      pickupArea: "North neighborhood",
      pickupInstructions: "Private pickup details",
      availableUntil: new Date(Date.now() + 86400000),
      ownerId: user._id,
    });

    await agent.delete("/api/auth/account").expect(403);
    await agent
      .delete("/api/auth/account")
      .set("X-CSRF-Token", login.body.csrfToken)
      .expect(204);
    expect(await User.countDocuments({ email })).toBe(0);
    expect(await UserSession.countDocuments({})).toBe(0);
    expect(await Listing.countDocuments({ ownerId: user._id })).toBe(0);
  });

  test("uses one-time reset tokens, expires other sessions, and permits the new password", async () => {
    const credentials = await registerAccount();
    const agent = request.agent(app);
    const login = await agent
      .post("/api/auth/login")
      .send(credentials)
      .expect(200);
    const user = await User.findOne({ email: credentials.email });
    const csrfToken = login.body.csrfToken;

    await agent
      .post("/api/auth/request-password-reset")
      .set("X-CSRF-Token", csrfToken)
      .send({ email: credentials.email })
      .expect(202);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    const resetToken = sendPasswordResetEmail.mock.calls[0][1];

    await request(app)
      .post("/api/auth/reset-password")
      .send({ token: resetToken, password: "new secure passphrase" })
      .expect(200);
    expect(await UserSession.countDocuments({ userId: user._id })).toBe(0);

    await request(app)
      .post("/api/auth/login")
      .send({ email: credentials.email, password: credentials.password })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ email: credentials.email, password: "new secure passphrase" })
      .expect(200);
    await request(app)
      .post("/api/auth/reset-password")
      .send({ token: resetToken, password: "another secure passphrase" })
      .expect(400);
  });

  test("does not reveal account existence in reset responses", async () => {
    const response = await request(app)
      .post("/api/auth/request-password-reset")
      .send({ email: "missing@example.com" })
      .expect(202);

    expect(response.body.message).toMatch(/instructions will be sent/i);
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(sendAccountNotice).toHaveBeenCalledWith(
      { email: "missing@example.com" },
      "password-reset"
    );
  });

  test("keeps duplicate registration responses generic without requiring email delivery", async () => {
    const credentials = await registerAccount();
    const response = await request(app)
      .post("/api/auth/register")
      .send({ ...credentials, displayName: "Another Name" })
      .expect(202);

    expect(response.body.message).toMatch(/try signing in/i);
    expect(sendAccountNotice).not.toHaveBeenCalled();
  });

  test("creates an account without requiring SMTP settings or creating a verification token", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        email: "no-email@example.com",
        displayName: "Local Neighbor",
        password: "correct horse battery",
      })
      .expect(202);

    expect(response.body.message).toMatch(/try signing in/i);
    expect(await User.countDocuments({ email: "no-email@example.com" })).toBe(1);
    expect(await EmailToken.countDocuments({})).toBe(0);
    expect(sendAccountNotice).not.toHaveBeenCalled();
  });

  test("rejects short passwords and invalid email input", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ email: "not-an-email", displayName: "Neighbor", password: "short" })
      .expect(400);
    expect(await User.countDocuments({})).toBe(0);
  });
});
