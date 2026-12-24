const express = require("express");
const mongoose = require("mongoose");
const Claim = require("../models/Claim");
const Listing = require("../models/Listing");
const User = require("../models/User");
const { loadSession, requireAuth, requireCsrf } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/security");
const { sendClaimNotice } = require("../services/email");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const MAX_LIMIT = 100;
const acceptedStatuses = ["accepted", "completed"];

router.use(loadSession);

function availableListingFilter(listingId) {
  return {
    _id: listingId,
    isPublic: true,
    ownerId: { $exists: true },
    status: "Available",
    availableUntil: { $gt: new Date() },
  };
}

function isValidId(id) {
  return mongoose.isValidObjectId(id);
}

function parseLimit(value) {
  if (value === undefined) return 24;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= MAX_LIMIT ? parsed : null;
}

function encodeCursor(document) {
  return Buffer.from(JSON.stringify({
    createdAt: document.createdAt.toISOString(),
    id: document._id.toString(),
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
      !isValidId(cursor.id) ||
      Buffer.from(decoded).toString("base64url") !== value
    ) return null;
    return { createdAt: new Date(cursor.createdAt), id: new mongoose.Types.ObjectId(cursor.id) };
  } catch {
    return null;
  }
}

function getPagination(req, res) {
  const limit = parseLimit(req.query.limit);
  if (!limit) {
    res.status(400).json({ error: `limit must be from 1 to ${MAX_LIMIT}` });
    return null;
  }
  const cursor = req.query.cursor === undefined ? null : decodeCursor(req.query.cursor);
  if (req.query.cursor !== undefined && !cursor) {
    res.status(400).json({ error: "cursor is invalid" });
    return null;
  }
  return { limit, cursor };
}

function cursorFilter(cursor, direction = -1) {
  return cursor
    ? {
      $or: [
        { createdAt: { [direction < 0 ? "$lt" : "$gt"]: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { [direction < 0 ? "$lt" : "$gt"]: cursor.id } },
      ],
    }
    : {};
}

async function deliverNotice(req, user, event) {
  try {
    await sendClaimNotice(user, event);
    return true;
  } catch (error) {
    console.error(JSON.stringify({
      level: "error",
      event: "claim_notice_failed",
      requestId: req.requestId,
      errorType: error.name,
    }));
    return false;
  }
}

function safeListing(listing, includePickupInstructions = false) {
  if (!listing) return null;
  const result = {
    id: listing._id.toString(),
    title: listing.title,
    category: listing.category,
    pickupArea: listing.pickupArea,
    availableUntil: listing.availableUntil,
    status: listing.status,
  };
  if (includePickupInstructions) result.pickupInstructions = listing.pickupInstructions;
  return result;
}

function serializeClaim(claim, listing, claimant) {
  return {
    id: claim._id.toString(),
    status: claim.status,
    message: claim.message,
    createdAt: claim.createdAt,
    updatedAt: claim.updatedAt,
    listing: safeListing(listing, acceptedStatuses.includes(claim.status)),
    claimant: claimant ? {
      id: claimant._id.toString(),
      displayName: claimant.displayName,
    } : undefined,
  };
}

const claimLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 1000 : 20,
});

router.post(
  "/listings/:listingId",
  requireAuth,
  requireCsrf,
  claimLimiter,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.listingId)) return res.status(400).json({ error: "Invalid listing id" });
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Request body must be a JSON object" });
    }
    if (Object.keys(body).some((field) => field !== "message")) {
      return res.status(400).json({ error: "Only message is accepted" });
    }
    if (
      body.message !== undefined &&
      (typeof body.message !== "string" || body.message.trim().length > 500)
    ) {
      return res.status(400).json({ error: "message must be 500 characters or fewer" });
    }

    const listing = await Listing.findOne(availableListingFilter(req.params.listingId));
    if (!listing) return res.status(404).json({ error: "Listing not found or unavailable" });
    if (listing.ownerId.equals(req.user._id)) {
      return res.status(403).json({ error: "You cannot claim your own listing" });
    }
    if (!await User.exists({ _id: req.user._id, deletingAt: null })) {
      return res.status(401).json({ error: "Account is being deleted" });
    }

    try {
      const claim = await Claim.create({
        listingId: listing._id,
        claimantId: req.user._id,
        message: body.message?.trim() || "",
      });
      if (!await User.exists({ _id: req.user._id, deletingAt: null })) {
        await Claim.deleteOne({ _id: claim._id });
        return res.status(401).json({ error: "Account is being deleted" });
      }
      if (!await Listing.exists(availableListingFilter(listing._id))) {
        await Claim.deleteOne({ _id: claim._id, status: "pending" });
        return res.status(409).json({ error: "Listing is no longer available for claims" });
      }
      const owner = await User.findById(listing.ownerId);
      const noticeSent = owner ? await deliverNotice(req, owner, "requested") : false;
      return res.status(201).json({
        claim: serializeClaim(claim, listing),
        noticeSent,
      });
    } catch (error) {
      if (error.code === 11000) {
        const existing = await Claim.findOne({ listingId: listing._id, claimantId: req.user._id });
        if (existing?.status === "declined") {
          if (!await Listing.exists(availableListingFilter(listing._id))) {
            return res.status(409).json({ error: "Listing is no longer available for claims" });
          }
          const reopened = await Claim.findOneAndUpdate(
            { _id: existing._id, status: "declined" },
            {
              $set: {
                status: "pending",
                message: body.message?.trim() || "",
                createdAt: new Date(),
              },
              $unset: { reviewedBy: 1, reviewedAt: 1 },
            },
            { new: true }
          );
          if (reopened) {
            if (!await Listing.exists(availableListingFilter(listing._id))) {
              await Claim.updateOne(
                { _id: reopened._id, status: "pending" },
                {
                  $set: {
                    status: "declined",
                    reviewedBy: existing.reviewedBy,
                    reviewedAt: existing.reviewedAt,
                  },
                }
              );
              return res.status(409).json({ error: "Listing is no longer available for claims" });
            }
            const owner = await User.findById(listing.ownerId);
            const noticeSent = owner ? await deliverNotice(req, owner, "requested") : false;
            return res.status(201).json({ claim: serializeClaim(reopened, listing), noticeSent });
          }
        }
        return res.status(409).json({ error: "You have already requested this listing" });
      }
      throw error;
    }
  })
);

router.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const pagination = getPagination(req, res);
    if (!pagination) return;
    if (req.query.listingId !== undefined && !isValidId(req.query.listingId)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }
    const filter = {
      claimantId: req.user._id,
      ...cursorFilter(pagination.cursor),
    };
    if (req.query.listingId) filter.listingId = req.query.listingId;
    const matches = await Claim.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(pagination.limit + 1)
      .populate("listingId", "title category pickupArea availableUntil status pickupInstructions");
    const hasMore = matches.length > pagination.limit;
    const claims = hasMore ? matches.slice(0, pagination.limit) : matches;
    return res.json({
      claims: claims.map((claim) =>
        serializeClaim(claim, claim.listingId, req.user)
      ),
      pagination: {
        limit: pagination.limit,
        hasMore,
        nextCursor: hasMore ? encodeCursor(claims[claims.length - 1]) : null,
      },
    });
  })
);

router.get(
  "/listings/:listingId",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.listingId)) return res.status(400).json({ error: "Invalid listing id" });
    const pagination = getPagination(req, res);
    if (!pagination) return;
    const listing = await Listing.findOne({ _id: req.params.listingId, ownerId: req.user._id });
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    const matches = await Claim.find({
      listingId: listing._id,
      ...cursorFilter(pagination.cursor, 1),
    })
      .sort({ createdAt: 1, _id: 1 })
      .limit(pagination.limit + 1)
      .populate("claimantId", "displayName");
    const hasMore = matches.length > pagination.limit;
    const claims = hasMore ? matches.slice(0, pagination.limit) : matches;
    return res.json({
      claims: claims.map((claim) => serializeClaim(claim, listing, claim.claimantId)),
      pagination: {
        limit: pagination.limit,
        hasMore,
        nextCursor: hasMore ? encodeCursor(claims[claims.length - 1]) : null,
      },
    });
  })
);

router.patch(
  "/:claimId",
  requireAuth,
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.claimId)) return res.status(400).json({ error: "Invalid claim id" });
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length !== 1 ||
      !["accepted", "declined"].includes(req.body.status)
    ) {
      return res.status(400).json({ error: "status must be accepted or declined" });
    }

    const claim = await Claim.findById(req.params.claimId);
    if (!claim) return res.status(404).json({ error: "Claim not found" });
    const listing = await Listing.findOne({ _id: claim.listingId, ownerId: req.user._id });
    if (!listing) return res.status(404).json({ error: "Claim not found" });
    if (claim.status !== "pending") return res.status(409).json({ error: "Claim is no longer pending" });

    if (req.body.status === "declined") {
      const declined = await Claim.findOneAndUpdate(
        { _id: claim._id, status: "pending" },
        { $set: { status: "declined", reviewedBy: req.user._id, reviewedAt: new Date() } },
        { new: true }
      );
      if (!declined) return res.status(409).json({ error: "Claim is no longer pending" });
      const claimant = await User.findById(claim.claimantId);
      const noticeSent = claimant ? await deliverNotice(req, claimant, "declined") : false;
      return res.json({ claim: serializeClaim(declined, listing), noticeSent });
    }

    if (
      !await User.exists({ _id: req.user._id, deletingAt: null }) ||
      !await User.exists({ _id: claim.claimantId, deletingAt: null })
    ) {
      return res.status(409).json({ error: "Claim participant account is unavailable" });
    }

    const now = new Date();
    const reserved = await Listing.findOneAndUpdate(
      {
        _id: listing._id,
        ownerId: req.user._id,
        isPublic: true,
        status: "Available",
        availableUntil: { $gt: now },
        $or: [{ acceptedClaimId: null }, { acceptedClaimId: { $exists: false } }],
      },
      { $set: { status: "Claimed", acceptedClaimId: claim._id } },
      { new: true }
    );
    if (!reserved) {
      return res.status(409).json({ error: "Listing is no longer available for claims" });
    }

    const accepted = await Claim.findOneAndUpdate(
      { _id: claim._id, status: "pending" },
      { $set: { status: "accepted", reviewedBy: req.user._id, reviewedAt: now } },
      { new: true }
    );
    if (!accepted) {
      await Listing.updateOne(
        { _id: listing._id, acceptedClaimId: claim._id, status: "Claimed" },
        { $set: { status: "Available" }, $unset: { acceptedClaimId: 1 } }
      );
      return res.status(409).json({ error: "Claim is no longer pending" });
    }

    const [ownerStillActive, claimantStillActive] = await Promise.all([
      User.exists({ _id: req.user._id, deletingAt: null }),
      User.exists({ _id: accepted.claimantId, deletingAt: null }),
    ]);
    if (!ownerStillActive || !claimantStillActive) {
      await Promise.all([
        Claim.updateOne(
          { _id: accepted._id, status: "accepted" },
          {
            $set: {
              status: "declined",
              reviewedBy: req.user._id,
              reviewedAt: new Date(),
            },
          }
        ),
        Listing.updateOne(
          { _id: listing._id, acceptedClaimId: accepted._id, status: "Claimed" },
          { $set: { status: "Available" }, $unset: { acceptedClaimId: 1 } }
        ),
      ]);
      return res.status(409).json({ error: "Claim participant account is unavailable" });
    }

    const competingClaims = await Claim.find({
      listingId: listing._id,
      _id: { $ne: accepted._id },
      status: "pending",
    }).select("claimantId");
    await Claim.updateMany(
      { listingId: listing._id, _id: { $ne: accepted._id }, status: "pending" },
      { $set: { status: "declined", reviewedBy: req.user._id, reviewedAt: now } }
    );
    await Promise.all(competingClaims.map(async (competingClaim) => {
      const competingClaimant = await User.findById(competingClaim.claimantId);
      if (competingClaimant) await deliverNotice(req, competingClaimant, "declined");
    }));
    const claimant = await User.findById(accepted.claimantId);
    const noticeSent = claimant ? await deliverNotice(req, claimant, "accepted") : false;
    return res.json({
      claim: serializeClaim(accepted, reserved),
      noticeSent,
    });
  })
);

router.post(
  "/:claimId/complete",
  requireAuth,
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (!isValidId(req.params.claimId)) return res.status(400).json({ error: "Invalid claim id" });
    const body = req.body ?? {};
    if (typeof body !== "object" || Array.isArray(body) || Object.keys(body).length) {
      return res.status(400).json({ error: "Request body must be empty" });
    }
    const claim = await Claim.findById(req.params.claimId);
    if (!claim) return res.status(404).json({ error: "Claim not found" });
    const listing = await Listing.findOne({
      _id: claim.listingId,
      ownerId: req.user._id,
      status: "Claimed",
      acceptedClaimId: claim._id,
    });
    if (!listing) return res.status(404).json({ error: "Accepted claim not found" });
    if (claim.status !== "accepted") return res.status(409).json({ error: "Claim is not awaiting pickup" });

    const pickedUp = await Listing.findOneAndUpdate(
      { _id: listing._id, ownerId: req.user._id, status: "Claimed", acceptedClaimId: claim._id },
      { $set: { status: "PickedUp" } },
      { new: true }
    );
    if (!pickedUp) return res.status(409).json({ error: "Pickup status changed; refresh and try again" });
    const completed = await Claim.findOneAndUpdate(
      { _id: claim._id, status: "accepted" },
      { $set: { status: "completed", reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!completed) {
      await Listing.updateOne(
        { _id: listing._id, acceptedClaimId: claim._id, status: "PickedUp" },
        { $set: { status: "Claimed" } }
      );
      return res.status(409).json({ error: "Claim is no longer awaiting pickup" });
    }

    const claimant = await User.findById(completed.claimantId);
    const noticeSent = claimant ? await deliverNotice(req, claimant, "completed") : false;
    return res.json({ claim: serializeClaim(completed, pickedUp), noticeSent });
  })
);

module.exports = router;
