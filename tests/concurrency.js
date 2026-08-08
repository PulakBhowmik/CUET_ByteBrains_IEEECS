// =============================================================================
// tests/concurrency.js
// =============================================================================
// SCENARIO A — Oversell prevention.
//
// Goal: prove that even when N concurrent clients try to hold the same seat,
// exactly ONE booking succeeds and the remaining N-1 get 409 seat_unavailable.
//
// This is the canonical "no double-booking" demo for the hackathon.
//
// Run:
//   1) Start the stack  ->  docker compose up
//   2) Wait for /health -> curl http://localhost:3000/health
//   3) Seed data         -> the seed.sql is auto-loaded on first boot
//   4) Run this file     -> node tests/concurrency.js
//
// It is intentionally dependency-free (uses global `fetch`) so you don't
// need jest/supertest to run the demo. It's also wrapped in an IIFE so
// requiring it does nothing; only running it directly (`node` invokes it)
// executes the assertions.
// =============================================================================

"use strict";

const TARGET = process.env.TARGET || "http://localhost:3000";
const N = Number(process.env.N || 25); // concurrent buyers
let SEAT_ID = null;
let SHOWTIME_ID = null;

function log(line) {
  process.stdout.write(line + "\n");
}

function red(s)   { return "\x1b[31m" + s + "\x1b[0m"; }
function green(s) { return "\x1b[32m" + s + "\x1b[0m"; }
function bold(s)  { return "\x1b[1m"  + s + "\x1b[0m"; }

async function getJson(path) {
  const res = await fetch(TARGET + path);
  if (!res.ok) throw new Error("GET " + path + " -> " + res.status);
  return res.json();
}

async function pickSeat() {
  // 1) find any showtime that has at least one AVAILABLE seat
  const showtimes = await getJson("/api/showtimes");
  if (!showtimes.length) {
    throw new Error("no showtimes in DB — run docker compose up to seed");
  }
  for (const s of showtimes) {
    let seats;
    try {
      seats = await getJson("/api/showtimes/" + s.id + "/seats");
    } catch (_e) {
      continue;
    }
    const free = seats.find(function (x) { return x.status === "AVAILABLE"; });
    if (free) {
      SHOWTIME_ID = s.id;
      SEAT_ID = free.id;
      log(green("picked seat " + free.id + " on showtime " + s.id + " (free: " + seats.filter(function (x) { return x.status === "AVAILABLE"; }).length + "/" + seats.length + ")"));
      return;
    }
  }
  throw new Error("no AVAILABLE seat in any showtime — reset DB or pick a different showtime");
}

async function tryHold(i) {
  const t0 = Date.now();
  const res = await fetch(TARGET + "/api/holds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      showtimeId: SHOWTIME_ID,
      seatId: SEAT_ID,
      userId: "racer_" + i,
      phone: "+8801712" + String(100000 + i).slice(-6),
    }),
  });
  const dt = Date.now() - t0;
  let body = null;
  try { body = await res.json(); } catch (_e) { /* ignore */ }
  return { i: i, status: res.status, dt: dt, body: body };
}

function summarize(results) {
  const winners = results.filter(function (r) { return r.status === 200 || r.status === 201; });
  const losers  = results.filter(function (r) { return r.status === 409; });
  const other   = results.filter(function (r) { return r.status !== 200 && r.status !== 201 && r.status !== 409; });
  return { winners: winners, losers: losers, other: other };
}

(async function main() {
  log(bold("==> /health"));
  try {
    const h = await getJson("/health");
    log("status=" + (h.status || "ok") + " db=" + (h.db || "?"));
  } catch (e) {
    log(red("server unreachable at " + TARGET + " — start it with `docker compose up`"));
    process.exit(2);
  }

  log(bold("==> picking an AVAILABLE seat"));
  await pickSeat();

  log(bold("==> firing " + N + " concurrent POST /api/holds for seat " + SEAT_ID + " on showtime " + SHOWTIME_ID));
  const t0 = Date.now();
  const results = await Promise.all(
    Array.from({ length: N }, function (_, i) { return tryHold(i); })
  );
  const elapsed = Date.now() - t0;

  const summary = summarize(results);
  log("elapsed_ms=" + elapsed);
  log("200_success=" + summary.winners.length);
  log("409_conflict=" + summary.losers.length);
  log("other="        + summary.other.length);

  if (summary.other.length) {
    for (const r of summary.other) {
      log(red("  [" + r.i + "] status=" + r.status + " body=" + JSON.stringify(r.body)));
    }
  }

  // Show a sample winner + a sample loser for the demo log.
  if (summary.winners.length) {
    const w = summary.winners[0];
    log(green("winner[" + w.i + "] bookingRef=" + (w.body && w.body.bookingRef) + " expiresAt=" + (w.body && w.body.expiresAt)));
  }
  if (summary.losers.length) {
    const l = summary.losers[0];
    log(red("loser[" + l.i + "] message=" + (l.body && (l.body.message || l.body.error))));
  }

  // ------------- assertion -------------------------------------------------
  let ok = true;
  if (summary.winners.length !== 1) {
    log(red("FAIL: expected exactly 1 success, got " + summary.winners.length));
    ok = false;
  }
  if (summary.losers.length !== N - 1) {
    log(red("FAIL: expected " + (N - 1) + " conflicts, got " + summary.losers.length));
    ok = false;
  }
  if (summary.other.length > 0) {
    log(red("FAIL: unexpected non-200/409 responses"));
    ok = false;
  }

  if (ok) {
    log(green(bold("PASS: no double-booking — oversell prevented")));
    process.exit(0);
  } else {
    log(red(bold("FAIL: concurrency test failed")));
    process.exit(1);
  }
})().catch(function (err) {
  log(red("fatal: " + (err && err.stack || err)));
  process.exit(2);
});
