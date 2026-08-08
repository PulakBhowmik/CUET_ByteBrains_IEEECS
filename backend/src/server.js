const app = require("./app");
const env = require("./config/env");

const server = app.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(
    `[cinemaseat] listening on http://localhost:${env.PORT}  (env=${env.NODE_ENV})`
  );
});

// Wrap EADDRINUSE (and any other listen error) so it prints a single
// readable line instead of a 30-line stack trace.
server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    // eslint-disable-next-line no-console
    console.error(
      `\n[cinemaseat] Port ${env.PORT} is already in use.\n` +
        `           Another instance is still running. Find it with:\n` +
        `             Get-NetTCPConnection -LocalPort ${env.PORT} -State Listen\n` +
        `           then:\n` +
        `             Stop-Process -Id <pid> -Force\n` +
        `           Or use:\n` +
        `             npm run dev   (auto-restarts without leaking ports)\n`
    );
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.error("[cinemaseat] server error:", err);
  process.exit(1);
});

// Graceful shutdown so nodemon restarts don't leak sockets.
function shutdown(sig) {
  return () => {
    // eslint-disable-next-line no-console
    console.log(`[cinemaseat] ${sig} received, closing...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
}
process.on("SIGINT", shutdown("SIGINT"));
process.on("SIGTERM", shutdown("SIGTERM"));
