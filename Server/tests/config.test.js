const { loadConfig, parseAllowedOrigins, parsePickupAreas } = require("../src/config");

describe("server configuration", () => {
  test("requires a MongoDB connection string", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow("MONGO_URI is required");
  });

  test("requires exact frontend origins in production", () => {
    expect(() => loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb://localhost/shareplate",
    })).toThrow("CLIENT_ORIGIN must contain at least one origin");
  });

  test("rejects wildcard and path origins", () => {
    expect(() => parseAllowedOrigins("*")).toThrow("Invalid CLIENT_ORIGIN");
    expect(() => parseAllowedOrigins("https://shareplate.example/path"))
      .toThrow("CLIENT_ORIGIN must contain exact http(s) origins");
  });

  test("requires broad area names instead of addresses", () => {
    expect(parsePickupAreas("North neighborhood,Central neighborhood"))
      .toEqual(["North neighborhood", "Central neighborhood"]);
    expect(() => parsePickupAreas("123 Main Street")).toThrow("coarse public neighborhood labels");
    expect(() => parsePickupAreas("Downtown, downtown")).toThrow("duplicate label");
  });

  test("requires HTTPS origins and explicit SMTP TLS in production", () => {
    expect(() => loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb://localhost/shareplate",
      CLIENT_ORIGIN: "http://shareplate.example",
      CLIENT_URL: "https://shareplate.example",
      SMTP_HOST: "smtp.example",
      SMTP_PORT: "587",
      SMTP_USER: "shareplate",
      SMTP_PASS: "placeholder",
      SMTP_SECURE: "false",
      EMAIL_FROM: "noreply@shareplate.example",
      PICKUP_AREAS: "North neighborhood,Central neighborhood",
    })).toThrow("CLIENT_ORIGIN must contain exact HTTPS origins");

    expect(() => loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb://localhost/shareplate",
      CLIENT_ORIGIN: "https://shareplate.example",
      CLIENT_URL: "https://shareplate.example",
      SMTP_HOST: "smtp.example",
      SMTP_PORT: "587",
      SMTP_USER: "shareplate",
      SMTP_PASS: "placeholder",
      EMAIL_FROM: "noreply@shareplate.example",
      PICKUP_AREAS: "North neighborhood,Central neighborhood",
    })).toThrow("SMTP_SECURE is required in production");
  });

  test("loads validated production configuration", () => {
    expect(loadConfig({
      NODE_ENV: "production",
      MONGO_URI: "mongodb+srv://cluster/shareplate",
      CLIENT_ORIGIN: "https://shareplate.example,https://www.shareplate.example",
      CLIENT_URL: "https://shareplate.example",
      SMTP_HOST: "smtp.example",
      SMTP_PORT: "587",
      SMTP_USER: "shareplate",
      SMTP_PASS: "placeholder",
      SMTP_SECURE: "false",
      EMAIL_FROM: "noreply@shareplate.example",
      PICKUP_AREAS: "North neighborhood,Central neighborhood",
      PORT: "8443",
      TRUST_PROXY: "true",
    })).toEqual({
      mongoUri: "mongodb+srv://cluster/shareplate",
      port: 8443,
      isProduction: true,
      allowedOrigins: ["https://shareplate.example", "https://www.shareplate.example"],
      pickupAreas: ["North neighborhood", "Central neighborhood"],
      trustProxy: true,
      logLevel: "info",
    });
  });
});
