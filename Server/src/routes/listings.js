const express = require("express");
const mongoose = require("mongoose");
const Claim = require("../models/Claim");
const Listing = require("../models/Listing");
const User = require("../models/User");
const { loadSession, requireAuth, requireCsrf } = require("../middleware/auth");
const { validateListing, validateStatus } = require("../middleware/validate");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const MAX_LIMIT = 100;

router.use(loadSession);

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function serializeListing(listing, user, canViewPickupDetails = false) {
  const isOwner = Boolean(user && listing.ownerId?.equals(user._id));
  const response = {
    _id: listing._id.toString(),
    title: listing.title,
    description: listing.description,
    category: listing.category,
    quantity: listing.quantity,
    pickupArea: listing.pickupArea,
    availableUntil: listing.availableUntil,
    status: listing.status,
    isOwner,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  };
  if (canViewPickupDetails) response.pickupInstructions = listing.pickupInstructions;
  return response;
}

function parseLimit(value) {
  if (value === undefined) return 24;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) return null;
  return parsed;
}

function encodeCursor(listing) {
  return Buffer.from(JSON.stringify({
    createdAt: listing.createdAt.toISOString(),
    id: listing._id.toString(),
  })).toString("base64url");
}

function decodeCursor(value) {
  if (typeof value !== "string" || value.length > 200) return null;
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const cursor = JSON.parse(decoded);
    if (
      typeof cursor.createdAt !== "string" ||
      Number.isNaN(Date.parse(cursor.createdAt)) ||
      !mongoose.isValidObjectId(cursor.id) ||
      Buffer.from(decoded).toString("base64url") !== value
    ) {
      return null;
    }
    return { createdAt: new Date(cursor.createdAt), id: new mongoose.Types.ObjectId(cursor.id) };
  } catch {
    return null;
  }
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { search, category, status } = req.query;
    if (
      (search !== undefined && typeof search !== "string") ||
      (category !== undefined && typeof category !== "string") ||
      (status !== undefined && typeof status !== "string")
    ) {
      return res.status(400).json({ error: "search, category, and status must be strings" });
    }
    if (search?.length > 100) {
      return res.status(400).json({ error: "search must be 100 characters or fewer" });
    }
    if (category?.length > 60) {
      return res.status(400).json({ error: "category must be 60 characters or fewer" });
    }
    if (req.query.page !== undefined) {
      return res.status(400).json({ error: "Use cursor pagination instead of page offsets" });
    }
    if (status !== undefined && !Listing.statuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status filter" });
    }

    const limit = parseLimit(req.query.limit) || (req.query.limit === undefined ? 24 : null);
    if (!limit) {
      return res.status(400).json({ error: `limit must be from 1 to ${MAX_LIMIT}` });
    }
    const cursor = req.query.cursor === undefined ? null : decodeCursor(req.query.cursor);
    if (req.query.cursor !== undefined && !cursor) {
      return res.status(400).json({ error: "cursor is invalid" });
    }

    const filter = {
      isPublic: true,
      ownerId: { $exists: true },
      availableUntil: { $gt: new Date() },
    };
    if (category?.trim()) filter.category = category.trim();
    if (status) filter.status = status;
    const clauses = [];
    if (search?.trim()) {
      const phrase = search.trim().replace(/(["\\])/g, "\\$1");
      clauses.push({ $text: { $search: `"${phrase}"` } });
    }
    if (cursor) {
      clauses.push({
        $or: [
          { createdAt: { $lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
        ],
      });
    }
    if (clauses.length) filter.$and = clauses;

    const matches = await Listing.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1);
    const hasMore = matches.length > limit;
    const listings = hasMore ? matches.slice(0, limit) : matches;

    return res.json({
      listings: listings.map((listing) => serializeListing(listing, req.user)),
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore ? encodeCursor(listings[listings.length - 1]) : null,
      },
    });
  })
);

router.get("/areas", (req, res) => {
  res.json({ areas: req.app.locals.config.pickupAreas });
});

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const listing = await Listing.findById(req.params.id);
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    const isOwner = req.user && listing.ownerId?.equals(req.user._id);
    if (!isOwner && (!listing.isPublic || !listing.ownerId || listing.availableUntil <= new Date())) {
      return res.status(404).json({ error: "Listing not found" });
    }
    const isAcceptedClaimant = req.user && listing.acceptedClaimId
      ? await Claim.exists({
        _id: listing.acceptedClaimId,
        listingId: listing._id,
        claimantId: req.user._id,
        status: { $in: ["accepted", "completed"] },
      })
      : false;
    return res.json({
      listing: serializeListing(listing, req.user, Boolean(isOwner || isAcceptedClaimant)),
    });
  })
);

router.post(
  "/",
  requireAuth,
  requireCsrf,
  validateListing,
  asyncHandler(async (req, res) => {
    const activeUser = await User.exists({ _id: req.user._id, deletingAt: null });
    if (!activeUser) return res.status(401).json({ error: "Account is being deleted" });
    if (req.body.status !== undefined && req.body.status !== "Available") {
      return res.status(400).json({ error: "New listings must start as Available" });
    }

    const listing = await Listing.create({
      ...req.body,
      ownerId: req.user._id,
      isPublic: false,
      status: "Available",
    });
    const userStillActive = await User.exists({ _id: req.user._id, deletingAt: null });
    if (!userStillActive) {
      await Listing.deleteOne({ _id: listing._id });
      return res.status(401).json({ error: "Account is being deleted" });
    }

    listing.isPublic = true;
    await listing.save();
    const confirmedActive = await User.exists({ _id: req.user._id, deletingAt: null });
    if (!confirmedActive) {
      await Listing.deleteOne({ _id: listing._id });
      return res.status(401).json({ error: "Account is being deleted" });
    }
    return res.status(201).json({ listing: serializeListing(listing, req.user, true) });
  })
);

router.put(
  "/:id",
  requireAuth,
  requireCsrf,
  validateListing,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const listing = await Listing.findOne({ _id: req.params.id, ownerId: req.user._id });
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (req.body.status !== undefined && req.body.status !== listing.status) {
      return res.status(409).json({ error: "Listing status changes must use the claim workflow" });
    }

    const nextStatus = req.body.status ?? listing.status;
    if (!listing.canTransitionTo(nextStatus)) {
      return res.status(400).json({ error: `Cannot change status from ${listing.status} to ${nextStatus}` });
    }

    for (const field of [
      "title",
      "description",
      "category",
      "quantity",
      "pickupArea",
      "pickupInstructions",
      "availableUntil",
    ]) {
      listing[field] = req.body[field];
    }
    listing.status = nextStatus;
    await listing.save();

    return res.json({ listing: serializeListing(listing, req.user, true) });
  })
);

router.patch(
  "/:id/status",
  requireAuth,
  requireCsrf,
  validateStatus,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const listing = await Listing.findOne({ _id: req.params.id, ownerId: req.user._id });
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (req.body.status !== listing.status) {
      return res.status(409).json({ error: "Listing status changes must use the claim workflow" });
    }
    if (!listing.canTransitionTo(req.body.status)) {
      return res.status(400).json({ error: `Cannot change status from ${listing.status} to ${req.body.status}` });
    }

    listing.status = req.body.status;
    await listing.save();
    return res.json({ listing: serializeListing(listing, req.user, true) });
  })
);

router.delete(
  "/:id",
  requireAuth,
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const listing = await Listing.findOneAndDelete({ _id: req.params.id, ownerId: req.user._id });
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    return res.json({ message: "Listing deleted" });
  })
);

module.exports = router;
