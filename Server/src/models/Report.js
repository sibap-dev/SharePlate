const mongoose = require("mongoose");

const REPORT_REASONS = ["unsafe_food", "inappropriate", "spam", "other"];
const REPORT_STATUSES = ["open", "resolved", "dismissed"];

const reportSchema = new mongoose.Schema(
  {
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
      index: true,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    reason: {
      type: String,
      enum: REPORT_REASONS,
      required: true,
    },
    details: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: "open",
      required: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

reportSchema.index({ status: 1, createdAt: 1 });
reportSchema.index(
  { listingId: 1, reporterId: 1 },
  { unique: true, partialFilterExpression: { status: "open" } }
);
reportSchema.statics.reasons = REPORT_REASONS;
reportSchema.statics.statuses = REPORT_STATUSES;

module.exports = mongoose.model("Report", reportSchema);
