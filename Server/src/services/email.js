const nodemailer = require("nodemailer");

function emailDeliveryError(failureReason, missingSettings = []) {
  const error = new Error("Email delivery failed");
  error.code = "EMAIL_DELIVERY_FAILED";
  error.failureReason = failureReason;
  error.missingSettings = missingSettings;
  return error;
}

function createTransport() {
  const requiredSettings = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "EMAIL_FROM"];
  const missingSettings = requiredSettings.filter((name) => !process.env[name]?.trim());
  if (missingSettings.length) {
    throw emailDeliveryError("smtp_configuration_missing", missingSettings);
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    requireTLS: process.env.SMTP_SECURE !== "true",
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}

async function sendAccountEmail({ to, subject, text }) {
  try {
    const transport = createTransport();
    await transport.sendMail({
      from: process.env.EMAIL_FROM,
      to,
      subject,
      text,
    });
  } catch (error) {
    if (error.code === "EMAIL_DELIVERY_FAILED") throw error;
    throw emailDeliveryError("smtp_transport_failed");
  }
}

async function sendAccountNotice(user, purpose) {
  const isRegistration = purpose === "registration";
  await sendAccountEmail({
    to: user.email,
    subject: isRegistration ? "SharePlate account request" : "SharePlate password assistance",
    text: isRegistration
      ? "A SharePlate registration was requested for this address. If you are creating a new account, follow the verification email. If you already have an account or did not make this request, no action is needed."
      : "SharePlate account assistance was requested for this address. If an account is eligible, the requested instructions will arrive separately. If you did not make this request, no action is needed.",
  });
}

async function sendPasswordResetEmail(user, token) {
  const clientUrl = process.env.CLIENT_URL;
  if (!clientUrl) throw emailDeliveryError("client_url_missing", ["CLIENT_URL"]);
  let link;
  try {
    link = new URL("/reset-password", clientUrl);
  } catch {
    throw emailDeliveryError("client_url_invalid", ["CLIENT_URL"]);
  }
  link.searchParams.set("token", token);
  await sendAccountEmail({
    to: user.email,
    subject: "Reset your SharePlate password",
    text: `Hello ${user.displayName},\n\nReset your password by opening this link:\n${link.href}\n\nIf you did not request this, you can ignore this message.`,
  });
}

async function sendClaimNotice(user, event) {
  const notices = {
    requested: {
      subject: "A SharePlate listing has a new claim request",
      action: "A neighbor requested your listing",
    },
    accepted: {
      subject: "Your SharePlate claim was accepted",
      action: "Your claim request was accepted",
    },
    declined: {
      subject: "Your SharePlate claim was declined",
      action: "Your claim request was declined",
    },
    completed: {
      subject: "Your SharePlate pickup was marked complete",
      action: "The pickup for your claim was marked complete",
    },
  };
  const notice = notices[event];
  if (!notice) throw new Error("Unsupported claim email event");
  await sendAccountEmail({
    to: user.email,
    subject: notice.subject,
    text: `Hello ${user.displayName},\n\n${notice.action} in SharePlate. Sign in to review the request.\n\nThis email does not include listing details or pickup instructions.`,
  });
}

module.exports = {
  sendAccountEmail,
  sendAccountNotice,
  sendClaimNotice,
  sendPasswordResetEmail,
};
