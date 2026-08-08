const env = require("../config/env");
const ApiError = require("../utils/apiError");

// In-memory OTP cache keyed by phone. Reset on server restart — fine for the
// demo. In PG this becomes a `otp_codes(phone, code, expires_at)` table.
const otpCache = new Map();

function _devCode(phone) {
  // Stable per phone so the demo is repeatable.
  const last4 = String(phone).replace(/\D/g, "").slice(-4) || "0000";
  return last4;
}

async function sendOtp({ phone }) {
  if (!phone || !/^\+?\d{8,15}$/.test(String(phone))) {
    throw ApiError.badRequest("phone is required and must be 8-15 digits");
  }

  const code = _devCode(phone);
  otpCache.set(phone, { code, expiresAt: Date.now() + 5 * 60 * 1000 });

  // Try the real gateway, but never fail the call if it is offline.
  try {
    const res = await fetch(`${env.GATEWAY_BASE_URL}/otp/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    if (res.ok) {
      const j = await res.json().catch(() => ({}));
      // If the gateway returned a real code, prefer that.
      if (j && j.code) otpCache.set(phone, { code: j.code, expiresAt: Date.now() + 5 * 60 * 1000 });
    }
  } catch (_e) {
    // gateway offline — keep the dev code.
  }

  // Always respond OK; never reveal the code in the response (security).
  return { success: true };
}

async function verifyOtp({ phone, code }) {
  if (!phone || !code) throw ApiError.badRequest("phone and code are required");

  const entry = otpCache.get(phone);
  if (!entry) throw ApiError.badRequest("No OTP pending for this phone. Send it first.");
  if (entry.expiresAt < Date.now()) {
    otpCache.delete(phone);
    throw ApiError.badRequest("OTP expired. Request a new one.");
  }
  if (entry.code !== String(code)) {
    throw ApiError.badRequest("Invalid OTP code.");
  }

  otpCache.delete(phone);
  return { success: true, phone };
}

module.exports = { sendOtp, verifyOtp };
