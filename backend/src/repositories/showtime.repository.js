const db = require("../db");

async function listShowtimesByMovie(movieId) {
  const result = await db.query(
    `SELECT s.id, s.movie_id, s.theatre_id, t.name as theatre_name, t.location as theatre_location,
            s.show_date, s.show_time, s.price, s.location
     FROM showtimes s
     LEFT JOIN theatres t ON s.theatre_id = t.id
     WHERE s.movie_id = $1
     ORDER BY s.show_date, s.show_time`,
    [movieId]
  );
  return result.rows;
}

async function findShowtimeById(id) {
  const result = await db.query(
    `SELECT s.id, s.movie_id, s.theatre_id, t.name as theatre_name, t.location as theatre_location,
            s.show_date, s.show_time, s.price, s.location
     FROM showtimes s
     LEFT JOIN theatres t ON s.theatre_id = t.id
     WHERE s.id = $1`,
    [id]
  );
  return result.rows.length > 0 ? result.rows[0] : null;
}

module.exports = { listShowtimesByMovie, findShowtimeById };