const mongoose = require("mongoose");

const STATUSES = ["Available", "Claimed", "PickedUp"];
const STATUS_TRANSITIONS = {
  Available: ["Claimed"],
  Claimed: ["Available", "PickedUp"],
  PickedUp: [],
};

const listingSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Quantity must be a positive integer",
      },
    },
    pickupArea: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    pickupInstructions: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    acceptedClaimId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Claim",
      default: null,
    },
    isPublic: {
      type: Boolean,
      default: true,
      required: true,
    },
    legacyReviewRequired: {
      type: Boolean,
      default: false,
      select: false,
    },
    availableUntil: {
      type: Date,
      required: true,
      validate: {
        validator: (date) => date > new Date(),
        message: "Available-until date must be in the future",
      },
    },
    status: {
      type: String,
      enum: STATUSES,
      default: "Available",
      required: true,
    },
  },
  { timestamps: true }
);

listingSchema.index({ isPublic: 1, status: 1, createdAt: -1 });
listingSchema.index({ ownerId: 1, createdAt: -1 });
listingSchema.index({ title: "text", description: "text" });

listingSchema.methods.canTransitionTo = function canTransitionTo(nextStatus) {
  if (nextStatus === this.status) return true;
  return STATUS_TRANSITIONS[this.status]?.includes(nextStatus) ?? false;
};

listingSchema.statics.statuses = STATUSES;

module.exports = mongoose.model("Listing", listingSchema);
