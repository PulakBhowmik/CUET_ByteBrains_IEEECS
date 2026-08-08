const db = require("../db");

async function listMovies() {
  const result = await db.query(
    `SELECT id, title, genre, duration_minutes, rating, poster_url, banner_url, description
     FROM movies
     ORDER BY id`
  );
  return result.rows;
}

async function findMovieById(id) {
  const result = await db.query(
    `SELECT id, title, genre, duration_minutes, rating, poster_url, banner_url, description
     FROM movies
     WHERE id = $1`,
    [id]
  );
  return result.rows.length > 0 ? result.rows[0] : null;
}

module.exports = { listMovies, findMovieById };