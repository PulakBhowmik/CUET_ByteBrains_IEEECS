const test = require("node:test");
const assert = require("node:assert/strict");
const { request, app } = require("./_helpers");

test("GET /health returns ok", async () => {
  const res = await request(app).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
  assert.equal(res.body.service, "cinemaseat-backend");
  assert.ok(typeof res.body.time === "string");
});

test("GET /api/movies returns array with seeded movies", async () => {
  const res = await request(app).get("/api/movies");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
  assert.ok(res.body.length >= 1);
  const m = res.body[0];
  assert.ok(m.id && m.title && m.poster);
});

test("GET /api/movies/:id/showtimes returns array", async () => {
  const movies = await request(app).get("/api/movies");
  const first = movies.body[0];
  const res = await request(app).get(`/api/movies/${first.id}/showtimes`);
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
  assert.ok(res.body.length >= 1);
  const s = res.body[0];
  assert.ok(s.id && s.movieId === first.id);
});

test("GET /api/showtimes/:id/seats returns 96 seats", async () => {
  const movies = await request(app).get("/api/movies");
  const showtimes = await request(app).get(`/api/movies/${movies.body[0].id}/showtimes`);
  const res = await request(app).get(`/api/showtimes/${showtimes.body[0].id}/seats`);
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 96);
  // Public shape — no `heldBy` field.
  for (const seat of res.body) {
    assert.equal(seat.heldBy, undefined);
  }
});

test("unknown route returns 404 envelope", async () => {
  const res = await request(app).get("/api/does-not-exist");
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.ok(typeof res.body.message === "string");
});
