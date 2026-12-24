jest.mock("nodemailer", () => ({
  createTransport: jest.fn(),
}));

const nodemailer = require("nodemailer");
const { sendAccountEmail, sendClaimNotice } = require("../src/services/email");

describe("SMTP transport security", () => {
  const originalEnv = { ...process.env };
  const sendMail = jest.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    nodemailer.createTransport.mockReturnValue({ sendMail });
    process.env.SMTP_HOST = "smtp.example";
    process.env.SMTP_PORT = "587";
    process.env.SMTP_USER = "shareplate";
    process.env.SMTP_PASS = "test-only-password";
    process.env.SMTP_SECURE = "false";
    process.env.EMAIL_FROM = "noreply@shareplate.example";
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test("requires STARTTLS when configured for a submission port", async () => {
    await sendAccountEmail({
      to: "person@example.com",
      subject: "SharePlate test",
      text: "Test message",
    });

    expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      port: 587,
      secure: false,
      requireTLS: true,
    }));
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  test("uses direct TLS when configured", async () => {
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";

    await sendAccountEmail({
      to: "person@example.com",
      subject: "SharePlate test",
      text: "Test message",
    });

    expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      port: 465,
      secure: true,
      requireTLS: false,
    }));
  });

  test("classifies missing SMTP settings without exposing configuration details", async () => {
    delete process.env.SMTP_HOST;

    await expect(sendAccountEmail({
      to: "person@example.com",
      subject: "SharePlate test",
      text: "Test message",
    })).rejects.toMatchObject({
      code: "EMAIL_DELIVERY_FAILED",
      message: "Email delivery failed",
      failureReason: "smtp_configuration_missing",
      missingSettings: ["SMTP_HOST"],
    });
  });

  test("classifies provider failures without returning provider error details", async () => {
    sendMail.mockRejectedValueOnce(new Error("Sensitive provider response"));

    await expect(sendAccountEmail({
      to: "person@example.com",
      subject: "SharePlate test",
      text: "Test message",
    })).rejects.toMatchObject({
      code: "EMAIL_DELIVERY_FAILED",
      message: "Email delivery failed",
      failureReason: "smtp_transport_failed",
    });
  });

  test("claim emails never include private pickup instructions", async () => {
    await sendClaimNotice(
      { email: "neighbor@example.com", displayName: "Neighbor" },
      "accepted"
    );

    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: "neighbor@example.com",
      subject: "Your SharePlate claim was accepted",
      text: expect.stringContaining("Sign in to review the request"),
    }));
    expect(sendMail.mock.calls[0][0].text).not.toContain("12 Main Street");
  });
});
