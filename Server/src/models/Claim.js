const mongoose = require("mongoose");

const CLAIM_STATUSES = ["pending", "accepted", "declined", "completed"];

const claimSchema = new mongoose.Schema(
  {
    listingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    claimantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    message: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    status: {
      type: String,
      enum: CLAIM_STATUSES,
      default: "pending",
      required: true,
    },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

claimSchema.index({ listingId: 1, claimantId: 1 }, { unique: true });
claimSchema.index({ claimantId: 1, createdAt: -1 });
claimSchema.index({ listingId: 1, status: 1, createdAt: 1 });
claimSchema.statics.statuses = CLAIM_STATUSES;

module.exports = mongoose.model("Claim", claimSchema);
