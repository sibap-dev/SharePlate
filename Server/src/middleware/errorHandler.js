const mongoose = require("mongoose");

function errorHandler(err, req, res, _next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body contains invalid JSON" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large" });
  }
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: err.message });
  }
  if (err.code === "EMAIL_DELIVERY_FAILED") {
    console.error(JSON.stringify({
      level: "error",
      event: "email_delivery_failed",
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      failureReason: err.failureReason,
      missingSettings: err.missingSettings,
    }));
    return res.status(503).json({
      error: "Email delivery is unavailable. Check the server email settings and try again.",
      requestId: req.requestId,
    });
  }

  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500
    ? err.status
    : 500;
  if (status === 500) {
    console.error(JSON.stringify({
      level: "error",
      event: "request_error",
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      errorType: err.name,
    }));
    return res.status(500).json({ error: "Internal server error", requestId: req.requestId });
  }

  return res.status(status).json({ error: err.message || "Request failed" });
}

module.exports = errorHandler;
