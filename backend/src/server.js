// =============================================================================
// server.js — CinemaSeat backend boot
// =============================================================================
// Loads the Express app from app.js, starts the HTTP listener and (unless
// WORKER_DISABLED=1) also starts the background worker for hold expiry /
// abandoned-payment cleanup.
//
// All actual route / DB logic lives in app.js so the same code is exercised
// by supertest in CI.
// =============================================================================

const app = require("./app");
const worker = require("./worker");

const PORT = parseInt(process.env.PORT || "3000", 10);

const server = app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log("[server] listening on http://localhost:" + PORT);

  if (process.env.WORKER_DISABLED !== "1") {
    worker.start();
  }
});

// Graceful shutdown so containers can stop without dropping connections.
function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`[server] received ${signal}, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
