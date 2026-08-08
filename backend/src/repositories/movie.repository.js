const store = require("../data/memoryStore");

// TODO DATABASE: replace with `SELECT id, title, genre, ... FROM movies`.
function listMovies() {
  // Return a clone so callers can't mutate the store by reference.
  return store.movies.map((m) => ({ ...m }));
}

// TODO DATABASE: replace with `SELECT ... FROM movies WHERE id = $1`.
function findMovieById(id) {
  const m = store.movies.find((x) => x.id === id);
  return m ? { ...m } : null;
}

module.exports = { listMovies, findMovieById };