require("dotenv").config();

const cors = require("cors");
const express = require("express");
const mongoose = require("mongoose");
const { loadConfig } = require("./config");
const errorHandler = require("./middleware/errorHandler");
const { createRateLimiter, requestContext, securityHeaders } = require("./middleware/security");
const authRouter = require("./routes/auth");
const claimsRouter = require("./routes/claims");
const listingsRouter = require("./routes/listings");
const moderationRouter = require("./routes/moderation");
const reportsRouter = require("./routes/reports");

const app = express();
app.disable("x-powered-by");

const defaultOrigins = process.env.NODE_ENV === "production"
  ? []
  : ["http://localhost:5173"];
app.locals.config = {
  allowedOrigins: process.env.CLIENT_ORIGIN
    ? process.env.CLIENT_ORIGIN.split(",").map((origin) => origin.trim())
    : defaultOrigins,
  pickupAreas: process.env.PICKUP_AREAS
    ? process.env.PICKUP_AREAS.split(",").map((area) => area.trim()).filter(Boolean)
    : ["North neighborhood", "Central neighborhood", "South neighborhood"],
  isProduction: process.env.NODE_ENV === "production",
};

app.use(requestContext);
app.use(securityHeaders);
app.use(cors({
  origin(origin, callback) {
    if (!origin || app.locals.config.allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));
app.use(createRateLimiter());
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready" });
});

app.use("/api/listings", listingsRouter);
app.use("/api/claims", claimsRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/moderation", moderationRouter);
app.use("/api/auth", authRouter);
app.use(errorHandler);

async function start() {
  const config = loadConfig();
  app.locals.config = config;
  if (config.trustProxy) app.set("trust proxy", 1);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  return app.listen(config.port, () => {
    console.log(JSON.stringify({
      level: "info",
      event: "server_listening",
      port: config.port,
      environment: config.isProduction ? "production" : "development",
    }));
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Failed to start SharePlate API:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, start };
