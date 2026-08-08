// =============================================================================
// db.js — single PostgreSQL connection for the CinemaSeat backend.
// =============================================================================
// The connection string is taken from the existing DATABASE_URL environment
// variable (already wired up in docker-compose.yml).  This module is the
// only place that knows about pg; every repository / route uses either
//     db.query(text, params)        // simple query
//     db.pool.connect()             // transactional client
//
// We deliberately keep this file tiny and dependency-free so the boot path
// is obvious and grep-able.
// =============================================================================

const { Pool } = require("pg");

// Connection string resolution order:
//   1. process.env.DATABASE_URL  (set by docker-compose, Render, etc.)
//   2. Postgres superuser on localhost  (canonical local dev install)
//   3. The original docker-compose default (cinemaseat@db) as a last resort
//      so the app still boots in a compose stack with no env override.
//
// Override `DATABASE_URL` in `backend/.env` to point at your own Postgres.
const connectionString =
  process.env.DATABASE_URL ||
  (process.env.NODE_ENV === "production"
    ? "postgresql://cinemaseat:cinemaseat@db:5432/cinemaseat"
    : "postgresql://postgres:postgres@localhost:5432/postgres");

const pool = new Pool({
  connectionString,
  // Keep the pool small — the hold / webhook handlers are short and we don't
  // need many concurrent connections inside one container.
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

// Surface unexpected idle-client errors so they don't get swallowed.
pool.on("error", (err) => {
  console.error("[db] idle client error:", err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

// Convenience helpers used in a handful of places.
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_e) { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  withTransaction,
};
