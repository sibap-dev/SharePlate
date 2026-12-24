require("dotenv").config();

const mongoose = require("mongoose");

const legacyFilter = {
  pickupLocation: { $exists: true },
  pickupInstructions: { $exists: false },
};

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }
  await mongoose.connect(process.env.MONGO_URI);

  const collection = mongoose.connection.collection("listings");
  const legacyIds = await collection.find(legacyFilter, { projection: { _id: 1 } }).toArray();
  const apply = process.argv.includes("--apply");
  let modifiedCount = 0;

  if (apply && legacyIds.length) {
    const result = await collection.updateMany(legacyFilter, [
      {
        $set: {
          pickupInstructions: "$pickupLocation",
          isPublic: false,
          legacyReviewRequired: true,
        },
      },
    ]);
    modifiedCount = result.modifiedCount;
  }

  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    matchedCount: legacyIds.length,
    modifiedCount,
    listingIds: legacyIds.map(({ _id }) => _id.toString()),
    note: "Legacy pickup data remains private; set a public pickupArea and assign a verified owner before republishing.",
  }));
}

main()
  .catch((error) => {
    console.error("Legacy listing migration failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
