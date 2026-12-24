function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function parseAllowedOrigins(value, isProduction = false) {
  const origins = value.split(",").map((origin) => origin.trim()).filter(Boolean);
  if (!origins.length) {
    throw new Error("CLIENT_ORIGIN must contain at least one origin");
  }

  for (const origin of origins) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CLIENT_ORIGIN: ${origin}`);
    }
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.origin !== origin ||
      (isProduction && parsed.protocol !== "https:")
    ) {
      throw new Error(`CLIENT_ORIGIN must contain exact ${isProduction ? "HTTPS" : "http(s)"} origins: ${origin}`);
    }
  }

  return origins;
}

function parsePickupAreas(value, isProduction = false) {
  const areas = (value || (isProduction ? "" : "North neighborhood,Central neighborhood,South neighborhood"))
    .split(",")
    .map((area) => area.trim())
    .filter(Boolean);
  if (!areas.length) {
    throw new Error("PICKUP_AREAS must contain coarse public neighborhood labels");
  }

  const exactAddressPattern = /(?:^\d+\s+\S+)|\b(?:street|road|avenue|boulevard|lane|drive|court|highway|apartment|suite|unit)\b/i;
  const normalized = new Set();
  for (const area of areas) {
    if (area.length > 80 || exactAddressPattern.test(area)) {
      throw new Error(`PICKUP_AREAS must contain coarse public neighborhood labels: ${area}`);
    }
    const key = area.toLocaleLowerCase();
    if (normalized.has(key)) throw new Error(`PICKUP_AREAS contains a duplicate label: ${area}`);
    normalized.add(key);
  }
  return areas;
}

function loadConfig(env = process.env) {
  const mongoUri = env.MONGO_URI?.trim();
  if (!mongoUri) throw new Error("MONGO_URI is required");

  const isProduction = env.NODE_ENV === "production";
  const allowedOrigins = parseAllowedOrigins(
    env.CLIENT_ORIGIN || (isProduction ? "" : "http://localhost:5173"),
    isProduction
  );
  const pickupAreas = parsePickupAreas(env.PICKUP_AREAS, isProduction);
  if (isProduction) {
    for (const name of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_SECURE", "EMAIL_FROM", "CLIENT_URL", "PICKUP_AREAS"]) {
      if (!env[name]?.trim()) throw new Error(`${name} is required in production`);
    }
    if (!["true", "false"].includes(env.SMTP_SECURE)) {
      throw new Error("SMTP_SECURE must be true or false");
    }
    let clientOrigin;
    try {
      clientOrigin = new URL(env.CLIENT_URL).origin;
    } catch {
      throw new Error("CLIENT_URL must be a valid HTTPS URL");
    }
    if (!env.CLIENT_URL.startsWith("https://") || !allowedOrigins.includes(clientOrigin)) {
      throw new Error("CLIENT_URL must use HTTPS and its origin must be listed in CLIENT_ORIGIN");
    }
    if (!Number.isInteger(Number(env.SMTP_PORT)) || Number(env.SMTP_PORT) < 1 || Number(env.SMTP_PORT) > 65535) {
      throw new Error("SMTP_PORT must be an integer from 1 to 65535");
    }
  }
  const port = Number(env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }

  return Object.freeze({
    mongoUri,
    port,
    isProduction,
    allowedOrigins,
    pickupAreas,
    trustProxy: env.TRUST_PROXY === "true",
    logLevel: env.LOG_LEVEL || (isProduction ? "info" : "debug"),
  });
}

module.exports = { loadConfig, parseAllowedOrigins, parsePickupAreas };
