const express = require("express");
const mongoose = require("mongoose");
const Listing = require("../models/Listing");
const Report = require("../models/Report");
const { loadSession, requireAuth, requireCsrf, requireRole } = require("../middleware/auth");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
const MAX_LIMIT = 100;

router.use(loadSession);
router.use(requireAuth, requireRole("moderator", "admin"));

router.get(
  "/reports",
  asyncHandler(async (req, res) => {
    const limitValue = req.query.limit;
    const limit = limitValue === undefined
      ? 24
      : typeof limitValue === "string" && /^\d+$/.test(limitValue)
        ? Number(limitValue)
        : null;
    if (!limit || !Number.isSafeInteger(limit) || limit > MAX_LIMIT) {
      return res.status(400).json({ error: `limit must be from 1 to ${MAX_LIMIT}` });
    }
    const status = req.query.status === undefined ? "open" : req.query.status;
    if (typeof status !== "string" || !Report.statuses.includes(status)) {
      return res.status(400).json({ error: "Invalid report status" });
    }

    let cursor = null;
    if (req.query.cursor !== undefined) {
      if (typeof req.query.cursor !== "string" || req.query.cursor.length > 200) {
        return res.status(400).json({ error: "cursor is invalid" });
      }
      try {
        const decoded = Buffer.from(req.query.cursor, "base64url").toString("utf8");
        const parsed = JSON.parse(decoded);
        if (
          typeof parsed.createdAt !== "string" ||
          Number.isNaN(Date.parse(parsed.createdAt)) ||
          !mongoose.isValidObjectId(parsed.id) ||
          Buffer.from(decoded).toString("base64url") !== req.query.cursor
        ) throw new Error("invalid cursor");
        cursor = { createdAt: new Date(parsed.createdAt), id: new mongoose.Types.ObjectId(parsed.id) };
      } catch {
        return res.status(400).json({ error: "cursor is invalid" });
      }
    }

    const filter = { status };
    if (cursor) {
      filter.$or = [
        { createdAt: { $gt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $gt: cursor.id } },
      ];
    }
    const matches = await Report.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .populate("reporterId", "displayName")
      .populate("listingId", "title category pickupArea status isPublic");
    const hasMore = matches.length > limit;
    const reports = hasMore ? matches.slice(0, limit) : matches;
    return res.json({
      reports: reports.map((report) => ({
        id: report._id.toString(),
        reason: report.reason,
        details: report.details,
        status: report.status,
        createdAt: report.createdAt,
        reporter: report.reporterId
          ? { id: report.reporterId._id.toString(), displayName: report.reporterId.displayName }
          : null,
        listing: report.listingId
          ? {
            id: report.listingId._id.toString(),
            title: report.listingId.title,
            category: report.listingId.category,
            pickupArea: report.listingId.pickupArea,
            status: report.listingId.status,
            isPublic: report.listingId.isPublic,
          }
          : null,
      })),
      pagination: {
        limit,
        hasMore,
        nextCursor: hasMore
          ? Buffer.from(JSON.stringify({
            createdAt: reports[reports.length - 1].createdAt.toISOString(),
            id: reports[reports.length - 1]._id.toString(),
          })).toString("base64url")
          : null,
      },
    });
  })
);

router.patch(
  "/reports/:reportId",
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.reportId)) {
      return res.status(400).json({ error: "Invalid report id" });
    }
    const body = req.body;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !["resolved", "dismissed"].includes(body.status)
    ) {
      return res.status(400).json({ error: "status must be resolved or dismissed" });
    }
    const report = await Report.findOneAndUpdate(
      { _id: req.params.reportId, status: "open" },
      { $set: { status: body.status, reviewedBy: req.user._id, reviewedAt: new Date() } },
      { new: true }
    );
    if (!report) return res.status(404).json({ error: "Open report not found" });
    return res.json({
      report: {
        id: report._id.toString(),
        status: report.status,
        reviewedAt: report.reviewedAt,
      },
    });
  })
);

router.patch(
  "/listings/:listingId/visibility",
  requireCsrf,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.listingId)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }
    const body = req.body;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      typeof body.isPublic !== "boolean"
    ) {
      return res.status(400).json({ error: "isPublic must be a boolean" });
    }
    const listing = await Listing.findOneAndUpdate(
      {
        _id: req.params.listingId,
        ownerId: { $exists: true },
        ...(body.isPublic ? { availableUntil: { $gt: new Date() } } : {}),
      },
      { $set: { isPublic: body.isPublic } },
      { new: true }
    );
    if (!listing) return res.status(404).json({ error: "Eligible listing not found" });
    return res.json({
      listing: {
        id: listing._id.toString(),
        isPublic: listing.isPublic,
        status: listing.status,
      },
    });
  })
);

module.exports = router;
