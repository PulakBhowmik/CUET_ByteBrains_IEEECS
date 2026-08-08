const store = require("../data/memoryStore");

// TODO DATABASE: replace with
//   SELECT s.id, s.movie_id, s.theatre_id, t.name, t.location,
//          s.date, s.start_time, s.price
//   FROM showtimes s JOIN theatres t ON s.theatre_id = t.id
//   WHERE s.movie_id = $1
function listShowtimesByMovie(movieId) {
  return store.showtimes
    .filter((s) => s.movieId === movieId)
    .map((s) => ({ ...s }));
}

// TODO DATABASE: replace with single-row SELECT.
function findShowtimeById(id) {
  const s = store.showtimes.find((x) => x.id === id);
  return s ? { ...s } : null;
}

module.exports = { listShowtimesByMovie, findShowtimeById };