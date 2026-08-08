// Common test helpers. Keep tiny — this isn't a framework.
process.env.NODE_ENV = process.env.NODE_ENV || "test";
process.env.HOLD_TTL_SECONDS = process.env.HOLD_TTL_SECONDS || "300";
process.env.GATEWAY_BASE_URL = process.env.GATEWAY_BASE_URL || "http://127.0.0.1:1";
process.env.BACKEND_PUBLIC_URL = process.env.BACKEND_PUBLIC_URL || "http://localhost:3000";
process.env.FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "*";

const request = require("supertest");
const app = require("../src/app");

module.exports = { app, request };
