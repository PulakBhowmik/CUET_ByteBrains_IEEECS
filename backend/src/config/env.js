// Centralised env loader. Anything that reads process.env should import from
// here so the rest of the codebase never has to think about defaults.

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });

function asInt(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: asInt(process.env.PORT, 3000),
  HOLD_TTL_SECONDS: asInt(process.env.HOLD_TTL_SECONDS, 300),
  GATEWAY_BASE_URL: process.env.GATEWAY_BASE_URL || "http://localhost:9000",
  BACKEND_PUBLIC_URL:
    process.env.BACKEND_PUBLIC_URL || `http://localhost:${asInt(process.env.PORT, 3000)}`,
  FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN || "http://127.0.0.1:5500",
  // Frontend SERVICE_FEE mirrors this for display parity; the backend also
  // adds this on top of the ticket price so the frontend can never inflate it.
  SERVICE_FEE: asInt(process.env.SERVICE_FEE, 30),
  CURRENCY: process.env.CURRENCY || "BDT",
};

module.exports = env;