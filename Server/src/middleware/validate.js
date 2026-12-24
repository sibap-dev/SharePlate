const STATUSES = ["Available", "Claimed", "PickedUp"];
const REQUIRED_FIELDS = [
  "title",
  "description",
  "category",
  "quantity",
  "pickupArea",
  "pickupInstructions",
  "availableUntil",
];
const OPTIONAL_FIELDS = ["status"];
const ALLOWED_FIELDS = new Set([...REQUIRED_FIELDS, ...OPTIONAL_FIELDS]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function sendValidationError(res, message) {
  return res.status(400).json({ error: message });
}

function validateListing(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }

  const unknownFields = Object.keys(body).filter((field) => !ALLOWED_FIELDS.has(field));
  if (unknownFields.length) {
    return sendValidationError(res, `Unknown field: ${unknownFields[0]}`);
  }

  for (const field of REQUIRED_FIELDS) {
    if (!(field in body)) {
      return sendValidationError(res, `${field} is required`);
    }
  }

  for (const field of ["title", "description", "category", "pickupArea", "pickupInstructions"]) {
    if (!isNonEmptyString(body[field])) {
      return sendValidationError(res, `${field} must be a non-empty string`);
    }
  }

  if (!req.app.locals.config.pickupAreas.includes(body.pickupArea.trim())) {
    return sendValidationError(res, "pickupArea must be one of the configured public neighborhood areas");
  }

  if (!Number.isInteger(body.quantity) || body.quantity <= 0) {
    return sendValidationError(res, "quantity must be a positive integer");
  }

  if (typeof body.availableUntil !== "string" || Number.isNaN(Date.parse(body.availableUntil))) {
    return sendValidationError(res, "availableUntil must be a valid datetime");
  }
  if (Date.parse(body.availableUntil) <= Date.now()) {
    return sendValidationError(res, "availableUntil must be in the future");
  }

  if (body.status !== undefined && !STATUSES.includes(body.status)) {
    return sendValidationError(res, "status must be Available, Claimed, or PickedUp");
  }

  next();
}

function validateStatus(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }

  const fields = Object.keys(body);
  if (fields.length !== 1 || fields[0] !== "status") {
    return sendValidationError(res, "Request body must contain only status");
  }
  if (!STATUSES.includes(body.status)) {
    return sendValidationError(res, "status must be Available, Claimed, or PickedUp");
  }

  next();
}

module.exports = { validateListing, validateStatus };
