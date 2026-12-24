const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Claim = require("../src/models/Claim");
const EmailToken = require("../src/models/EmailToken");
const Listing = require("../src/models/Listing");
const Report = require("../src/models/Report");
const User = require("../src/models/User");
const UserSession = require("../src/models/UserSession");
const { hashToken } = require("../src/services/auth");
const server = require("../src/server");

jest.mock("../src/services/email", () => ({
  sendAccountNotice: jest.fn().mockResolvedValue(undefined),
  sendClaimNotice: jest.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
}));

const { sendClaimNotice } = require("../src/services/email");
const { app } = server;

let mongoServer;
let nextEmail = 1;

const listingPayload = (overrides = {}) => ({
  title: "Fresh bread",
  description: "A loaf of sourdough bread",
  category: "Bakery",
  quantity: 2,
  pickupArea: "North neighborhood",
  pickupInstructions: "Collect from the side porch",
  availableUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  ...overrides,
});

async function createVerifiedAgent() {
  const agent = request.agent(app);
  const email = `neighbor${nextEmail++}@example.com`;
  const password = "correct horse battery";
  await agent.post("/api/auth/register").send({
    email,
    displayName: "Local Neighbor",
    password,
  }).expect(202);
  const response = await agent.post("/api/auth/login").send({ email, password }).expect(200);
  return {
    agent,
    csrfToken: response.body.csrfToken,
    email,
    userId: response.body.user.id,
  };
}

async function createSessionForRole(role) {
  const user = await User.create({
    email: `${role}${nextEmail++}@example.com`,
    displayName: `${role} user`,
    passwordHash: "test-password-hash",
    role,
  });
  const token = `session-${nextEmail++}`;
  const csrfToken = `csrf-${nextEmail++}`;
  await UserSession.create({
    userId: user._id,
    tokenHash: hashToken(token),
    csrfToken,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  return {
    user,
    cookie: `shareplate_session=${token}`,
    csrfToken,
  };
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Listing.init();
}, 600000);

afterEach(async () => {
  await Promise.all([
    Listing.deleteMany({}),
    Claim.deleteMany({}),
    Report.deleteMany({}),
    EmailToken.deleteMany({}),
    UserSession.deleteMany({}),
    User.deleteMany({}),
  ]);

  sendClaimNotice.mockClear();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe("SharePlate API", () => {
  test("exports its Express app as the Vercel function entrypoint", () => {
    expect(typeof server).toBe("function");
    expect(server.app).toBe(server);
    expect(typeof server.start).toBe("function");
  });

  test("returns the health status", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["x-request-id"]).toBeTruthy();
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  test("reports database readiness without exposing connection details", async () => {
    const response = await request(app).get("/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ready" });
    expect(JSON.stringify(response.body)).not.toContain("mongodb");
  });

  test("loads Vercel runtime configuration before handling API requests", async () => {
    const previousVercel = process.env.VERCEL;
    const previousMongoUri = process.env.MONGO_URI;
    process.env.VERCEL = "1";
    process.env.MONGO_URI = mongoServer.getUri();

    try {
      await mongoose.disconnect();
      const [sessionResponse, areasResponse] = await Promise.all([
        request(app).get("/api/auth/me").expect(200),
        request(app).get("/api/listings/areas").expect(200),
      ]);
      expect(sessionResponse.body).toEqual({ user: null, csrfToken: null });
      expect(areasResponse.body.areas).toEqual([
        "North neighborhood",
        "Central neighborhood",
        "South neighborhood",
      ]);
      expect(mongoose.connection.readyState).toBe(1);
      expect(app.locals.config.mongoUri).toBe(mongoServer.getUri());
      await request(app).get("/api/auth/me").expect(200);
    } finally {
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
      if (previousMongoUri === undefined) delete process.env.MONGO_URI;
      else process.env.MONGO_URI = previousMongoUri;
    }
  });

  test("does not grant credentialed CORS to an unconfigured origin", async () => {
    const response = await request(app)
      .get("/health")
      .set("Origin", "https://untrusted.example");

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  test("rejects a listing without a title", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const { title, ...payload } = listingPayload();
    const response = await agent.post("/api/listings").set("X-CSRF-Token", csrfToken).send(payload);

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/title is required/i);
  });

  test("requires a verified account and CSRF token before creating listings", async () => {
    await request(app)
      .post("/api/listings")
      .send(listingPayload())
      .expect(401);

    const { agent } = await createVerifiedAgent();
    await agent.post("/api/listings").send(listingPayload()).expect(403);
    expect(await Listing.countDocuments({})).toBe(0);
  });

  test("rejects a negative quantity", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const response = await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload({ quantity: -1 }));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/quantity/i);
  });

  test("rejects an invalid status", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const response = await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload({ status: "Donated" }));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/status/i);
  });

  test("rejects a public pickup area that is not configured", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const response = await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload({ pickupArea: "123 Main Street" }));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/configured public neighborhood areas/i);
  });

  test("filters listings by search text", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    await agent.post("/api/listings").set("X-CSRF-Token", csrfToken).send(listingPayload());
    await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload({ title: "Apples", description: "A bag of apples" }));

    const response = await request(app).get("/api/listings").query({ search: "sourdough" });

    expect(response.status).toBe(200);
    expect(response.body.listings).toHaveLength(1);
    expect(response.body.listings[0].title).toBe("Fresh bread");
  });

  test("filters listings by status", async () => {
    const owner = await createVerifiedAgent();
    const claimant = await createVerifiedAgent();
    const created = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const claim = await claimant.agent
      .post(`/api/claims/listings/${created.body.listing._id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({});
    await owner.agent
      .patch(`/api/claims/${claim.body.claim.id}`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ status: "accepted" });
    await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload({ title: "Apples", description: "Fresh apples" }));

    const response = await request(app).get("/api/listings").query({ status: "Claimed" });

    expect(response.status).toBe(200);
    expect(response.body.listings).toHaveLength(1);
    expect(response.body.listings[0].status).toBe("Claimed");
  });

  test("prevents self-claiming, duplicate requests, and exposes pickup details only after acceptance", async () => {
    const owner = await createVerifiedAgent();
    const claimant = await createVerifiedAgent();
    const listingResponse = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const listingId = listingResponse.body.listing._id;
    expect(listingResponse.body.listing.pickupInstructions).toBe("Collect from the side porch");
    const ownerBrowse = await owner.agent.get("/api/listings");
    expect(ownerBrowse.body.listings[0].isOwner).toBe(true);
    expect(ownerBrowse.body.listings[0]).not.toHaveProperty("pickupInstructions");
    await request(app)
      .post(`/api/claims/listings/${listingId}`)
      .send({})
      .expect(401);
    await claimant.agent
      .post(`/api/claims/listings/${listingId}`)
      .send({})
      .expect(403);
    await owner.agent
      .post(`/api/claims/listings/${listingId}`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({})
      .expect(403);
    await owner.agent
      .patch(`/api/listings/${listingId}/status`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ status: "Claimed" })
      .expect(409);
    const created = await claimant.agent
      .post(`/api/claims/listings/${listingId}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({ message: "I can pick this up today" })
      .expect(201);
    expect(created.body.claim.status).toBe("pending");
    expect(created.body.claim).not.toHaveProperty("pickupInstructions");
    const myListingClaim = await claimant.agent
      .get(`/api/claims/mine?listingId=${listingId}`)
      .expect(200);
    expect(myListingClaim.body.claims).toHaveLength(1);
    expect(myListingClaim.body.claims[0].status).toBe("pending");
    const ownerClaims = await owner.agent.get(`/api/claims/listings/${listingId}`).expect(200);
    expect(ownerClaims.body.claims[0]).toMatchObject({
      id: created.body.claim.id,
      claimant: { displayName: "Local Neighbor" },
    });
    await claimant.agent
      .post(`/api/claims/listings/${listingId}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({})
      .expect(409);

    await claimant.agent.get(`/api/listings/${listingId}`)
      .expect((response) => expect(response.body.listing).not.toHaveProperty("pickupInstructions"));
    await claimant.agent
      .patch(`/api/claims/${created.body.claim.id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({ status: "accepted" })
      .expect(404);
    const accepted = await owner.agent
      .patch(`/api/claims/${created.body.claim.id}`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ status: "accepted" })
      .expect(200);
    expect(accepted.body.claim.status).toBe("accepted");
    expect(sendClaimNotice).toHaveBeenCalledWith(
      expect.objectContaining({ email: claimant.email }),
      "accepted"
    );
    const privateDetails = await claimant.agent.get(`/api/listings/${listingId}`).expect(200);
    expect(privateDetails.body.listing.pickupInstructions).toBe("Collect from the side porch");
    await request(app).get(`/api/listings/${listingId}`)
      .expect((response) => expect(response.body.listing).not.toHaveProperty("pickupInstructions"));
    const completed = await owner.agent
      .post(`/api/claims/${created.body.claim.id}/complete`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({})
      .expect(200);
    expect(completed.body.claim.status).toBe("completed");
    expect((await Listing.findById(listingId)).status).toBe("PickedUp");
    expect((await claimant.agent.get("/api/claims/mine")).body.claims[0].listing.pickupInstructions)
      .toBe("Collect from the side porch");
  });

  test("declines competing pending claims when an owner accepts one request", async () => {
    const owner = await createVerifiedAgent();
    const firstClaimant = await createVerifiedAgent();
    const secondClaimant = await createVerifiedAgent();
    const listing = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const listingId = listing.body.listing._id;
    const first = await firstClaimant.agent
      .post(`/api/claims/listings/${listingId}`)
      .set("X-CSRF-Token", firstClaimant.csrfToken)
      .send({})
      .expect(201);
    const second = await secondClaimant.agent
      .post(`/api/claims/listings/${listingId}`)
      .set("X-CSRF-Token", secondClaimant.csrfToken)
      .send({})
      .expect(201);

    const [firstResult, secondResult] = await Promise.all([
      owner.agent
        .patch(`/api/claims/${first.body.claim.id}`)
        .set("X-CSRF-Token", owner.csrfToken)
        .send({ status: "accepted" }),
      owner.agent
        .patch(`/api/claims/${second.body.claim.id}`)
        .set("X-CSRF-Token", owner.csrfToken)
        .send({ status: "accepted" }),
    ]);

    expect([firstResult.status, secondResult.status].sort()).toEqual([200, 409]);
    expect(await Claim.countDocuments({ listingId, status: "accepted" })).toBe(1);
    expect(await Claim.countDocuments({ listingId, status: "declined" })).toBe(1);
    expect((await Listing.findById(listingId)).status).toBe("Claimed");
  });

  test("allows owners to decline requests without reserving the listing", async () => {
    const owner = await createVerifiedAgent();
    const claimant = await createVerifiedAgent();
    const listing = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const claim = await claimant.agent
      .post(`/api/claims/listings/${listing.body.listing._id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({})
      .expect(201);

    await owner.agent
      .patch(`/api/claims/${claim.body.claim.id}`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ status: "declined" })
      .expect(200);
    expect((await Claim.findById(claim.body.claim.id)).status).toBe("declined");
    expect((await Listing.findById(listing.body.listing._id)).status).toBe("Available");
    const retried = await claimant.agent
      .post(`/api/claims/listings/${listing.body.listing._id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({})
      .expect(201);
    expect(retried.body.claim.status).toBe("pending");
  });

  test("releases an accepted listing and removes claims when the claimant deletes their account", async () => {
    const owner = await createVerifiedAgent();
    const claimant = await createVerifiedAgent();
    const listing = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const claim = await claimant.agent
      .post(`/api/claims/listings/${listing.body.listing._id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({});
    await owner.agent
      .patch(`/api/claims/${claim.body.claim.id}`)
      .set("X-CSRF-Token", owner.csrfToken)
      .send({ status: "accepted" });

    await claimant.agent
      .delete("/api/auth/account")
      .set("X-CSRF-Token", claimant.csrfToken)
      .expect(204);

    expect(await Claim.countDocuments({ claimantId: claimant.userId })).toBe(0);
    const reopened = await Listing.findById(listing.body.listing._id);
    expect(reopened.status).toBe("Available");
    expect(reopened.acceptedClaimId).toBeNull();
  });

  test("does not leave a reserved listing when acceptance races claimant deletion", async () => {
    const owner = await createVerifiedAgent();
    const claimant = await createVerifiedAgent();
    const listing = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const claim = await claimant.agent
      .post(`/api/claims/listings/${listing.body.listing._id}`)
      .set("X-CSRF-Token", claimant.csrfToken)
      .send({});

    const [acceptResponse, deleteResponse] = await Promise.all([
      owner.agent
        .patch(`/api/claims/${claim.body.claim.id}`)
        .set("X-CSRF-Token", owner.csrfToken)
        .send({ status: "accepted" }),
      claimant.agent
        .delete("/api/auth/account")
        .set("X-CSRF-Token", claimant.csrfToken),
    ]);

    expect([200, 404, 409]).toContain(acceptResponse.status);
    expect(deleteResponse.status).toBe(204);
    expect(await Claim.countDocuments({ claimantId: claimant.userId })).toBe(0);
    const remainingListing = await Listing.findById(listing.body.listing._id);
    expect(remainingListing.status).toBe("Available");
    expect(remainingListing.acceptedClaimId).toBeNull();
  });

  test("requires moderators to review reports and safely hide or restore listings", async () => {
    const owner = await createVerifiedAgent();
    const reporter = await createVerifiedAgent();
    const moderator = await createSessionForRole("moderator");
    const listing = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const listingId = listing.body.listing._id;
    await request(app)
      .post(`/api/reports/listings/${listingId}`)
      .send({ reason: "unsafe_food" })
      .expect(401);
    await reporter.agent
      .post(`/api/reports/listings/${listingId}`)
      .send({ reason: "unsafe_food" })
      .expect(403);
    await reporter.agent
      .post("/api/reports/listings/not-an-id")
      .set("X-CSRF-Token", reporter.csrfToken)
      .send({ reason: "unsafe_food" })
      .expect(400);
    await reporter.agent
      .post(`/api/reports/listings/${listingId}`)
      .set("X-CSRF-Token", reporter.csrfToken)
      .send({ reason: "unsafe_food", details: "x".repeat(1001) })
      .expect(400);
    const report = await reporter.agent
      .post(`/api/reports/listings/${listingId}`)
      .set("X-CSRF-Token", reporter.csrfToken)
      .send({ reason: "made_up_reason" })
      .expect(400);
    expect(report.body.error).toMatch(/valid report reason/i);
    const submittedReport = await reporter.agent
      .post(`/api/reports/listings/${listingId}`)
      .set("X-CSRF-Token", reporter.csrfToken)
      .send({ reason: "unsafe_food", details: "The item may have been stored improperly." })
      .expect(201);
    await reporter.agent
      .post(`/api/reports/listings/${listingId}`)
      .set("X-CSRF-Token", reporter.csrfToken)
      .send({ reason: "spam" })
      .expect(409);
    await reporter.agent.get("/api/moderation/reports").expect(403);
    const queue = await request(app)
      .get("/api/moderation/reports")
      .set("Cookie", moderator.cookie)
      .expect(200);
    expect(queue.body.reports[0]).toMatchObject({
      reason: "unsafe_food",
      details: "The item may have been stored improperly.",
      listing: { title: "Fresh bread" },
    });
    expect(queue.body.reports[0].listing).not.toHaveProperty("pickupInstructions");

    await request(app)
      .patch(`/api/moderation/listings/${listingId}/visibility`)
      .set("Cookie", moderator.cookie)
      .set("X-CSRF-Token", moderator.csrfToken)
      .send({ isPublic: false })
      .expect(200);
    await request(app).get(`/api/listings/${listingId}`).expect(404);
    await request(app)
      .patch(`/api/moderation/reports/${submittedReport.body.report.id}`)
      .set("Cookie", moderator.cookie)
      .set("X-CSRF-Token", moderator.csrfToken)
      .send({ status: "resolved" })
      .expect(200);
    await request(app)
      .patch(`/api/moderation/listings/${listingId}/visibility`)
      .set("Cookie", moderator.cookie)
      .set("X-CSRF-Token", moderator.csrfToken)
      .send({ isPublic: true })
      .expect(200);
    expect((await Report.findById(submittedReport.body.report.id)).status).toBe("resolved");
    expect((await Listing.findById(listingId)).isPublic).toBe(true);
  });

  test("gets, updates, and deletes a listing", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const created = await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload());
    const id = created.body.listing._id;
    const fetched = await agent.get(`/api/listings/${id}`);
    const updated = await agent
      .put(`/api/listings/${id}`)
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload({ title: "Updated bread", quantity: 3 }));
    const deleted = await agent.delete(`/api/listings/${id}`).set("X-CSRF-Token", csrfToken);
    const missing = await request(app).get(`/api/listings/${id}`);

    expect(fetched.status).toBe(200);
    expect(updated.body.listing.title).toBe("Updated bread");
    expect(updated.body.listing.quantity).toBe(3);
    expect(deleted.status).toBe(200);
    expect(missing.status).toBe(404);
  });

  test("does not expose exact pickup details or owner identity publicly", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    const created = await agent
      .post("/api/listings")
      .set("X-CSRF-Token", csrfToken)
      .send(listingPayload());
    const id = created.body.listing._id;
    const publicResponse = await request(app).get("/api/listings");
    const ownerResponse = await agent.get(`/api/listings/${id}`);

    expect(publicResponse.body.listings[0]).toMatchObject({
      pickupArea: "North neighborhood",
      isOwner: false,
    });
    expect(publicResponse.body.listings[0]).not.toHaveProperty("pickupInstructions");
    expect(publicResponse.body.listings[0]).not.toHaveProperty("ownerId");
    expect(publicResponse.body.listings[0]).not.toHaveProperty("email");
    expect(ownerResponse.body.listing).toMatchObject({
      isOwner: true,
      pickupInstructions: "Collect from the side porch",
    });
  });

  test("prevents a different verified user from editing or deleting a listing", async () => {
    const owner = await createVerifiedAgent();
    const intruder = await createVerifiedAgent();
    const created = await owner.agent
      .post("/api/listings")
      .set("X-CSRF-Token", owner.csrfToken)
      .send(listingPayload());
    const id = created.body.listing._id;

    const outsiderView = await intruder.agent.get(`/api/listings/${id}`).expect(200);
    expect(outsiderView.body.listing).not.toHaveProperty("pickupInstructions");
    expect(outsiderView.body.listing.isOwner).toBe(false);
    await intruder.agent
      .put(`/api/listings/${id}`)
      .set("X-CSRF-Token", intruder.csrfToken)
      .send(listingPayload({ title: "Stolen listing" }))
      .expect(404);
    await intruder.agent
      .delete(`/api/listings/${id}`)
      .set("X-CSRF-Token", intruder.csrfToken)
      .expect(404);
    expect((await owner.agent.get(`/api/listings/${id}`)).body.listing.title).toBe("Fresh bread");
  });

  test("uses bounded cursor pagination and excludes legacy anonymous records", async () => {
    const { agent, csrfToken } = await createVerifiedAgent();
    await agent.post("/api/listings").set("X-CSRF-Token", csrfToken).send(listingPayload());
    await agent.post("/api/listings").set("X-CSRF-Token", csrfToken).send(listingPayload({ title: "Apples" }));
    await Listing.collection.insertOne({
      title: "Old listing",
      description: "Legacy anonymous listing",
      category: "Other",
      quantity: 1,
      pickupLocation: "Old exact address",
      availableUntil: new Date(Date.now() + 86400000),
      status: "Available",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const firstPage = await request(app).get("/api/listings").query({ limit: "1" });
    const secondPage = await request(app).get("/api/listings").query({
      limit: "1",
      cursor: firstPage.body.pagination.nextCursor,
    });
    const invalidLimit = await request(app).get("/api/listings").query({ limit: "101" });
    const invalidCursor = await request(app).get("/api/listings").query({ cursor: "not-a-cursor" });
    const oldOffset = await request(app).get("/api/listings").query({ page: "1000000" });

    expect(firstPage.body.listings).toHaveLength(1);
    expect(firstPage.body.pagination).toMatchObject({ limit: 1, hasMore: true });
    expect(firstPage.body.pagination.nextCursor).toBeTruthy();
    expect(secondPage.body.listings).toHaveLength(1);
    expect(secondPage.body.pagination.hasMore).toBe(false);
    expect(invalidLimit.status).toBe(400);
    expect(invalidCursor.status).toBe(400);
    expect(oldOffset.status).toBe(400);
    expect(firstPage.body.listings.some((item) => item.title === "Old listing")).toBe(false);
  });
});
