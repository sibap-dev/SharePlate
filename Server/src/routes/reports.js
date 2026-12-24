const express = require("express");
const mongoose = require("mongoose");
const Listing = require("../models/Listing");
const Report = require("../models/Report");
const User = require("../models/User");
const { loadSession, requireAuth, requireCsrf } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/security");

const router = express.Router();
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

router.use(loadSession);

router.post(
  "/listings/:listingId",
  requireAuth,
  requireCsrf,
  createRateLimiter({
    windowMs: 60 * 60 * 1000,
    limit: process.env.NODE_ENV === "test" ? 1000 : 10,
  }),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.listingId)) {
      return res.status(400).json({ error: "Invalid listing id" });
    }
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: "Request body must be a JSON object" });
    }
    if (Object.keys(body).some((field) => !["reason", "details"].includes(field))) {
      return res.status(400).json({ error: "Only reason and details are accepted" });
    }
    if (!Report.reasons.includes(body.reason)) {
      return res.status(400).json({ error: "Choose a valid report reason" });
    }
    if (
      body.details !== undefined &&
      (typeof body.details !== "string" || body.details.trim().length > 1000)
    ) {
      return res.status(400).json({ error: "details must be 1000 characters or fewer" });
    }

    const listing = await Listing.findOne({
      _id: req.params.listingId,
      isPublic: true,
      availableUntil: { $gt: new Date() },
    }).select("_id");
    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (!await User.exists({ _id: req.user._id, deletingAt: null })) {
      return res.status(401).json({ error: "Account is being deleted" });
    }

    let report;
    try {
      report = await Report.create({
        listingId: listing._id,
        reporterId: req.user._id,
        reason: body.reason,
        details: body.details?.trim() || "",
      });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ error: "You already have an open report for this listing" });
      }
      throw error;
    }
    if (!await User.exists({ _id: req.user._id, deletingAt: null })) {
      await Report.deleteOne({ _id: report._id });
      return res.status(401).json({ error: "Account is being deleted" });
    }
    return res.status(201).json({
      report: {
        id: report._id.toString(),
        status: report.status,
        message: "Report submitted for moderator review",
      },
    });
  })
);

module.exports = router;
