const movieRepo = require("../repositories/movie.repository");
const showtimeRepo = require("../repositories/showtime.repository");
const ApiError = require("../utils/apiError");

async function listShowtimesByMovie(movieId) {
  const movie = await movieRepo.findMovieById(movieId);
  if (!movie) {
    throw ApiError.notFound(`Movie '${movieId}' not found`);
  }
  return showtimeRepo.listShowtimesByMovie(movieId);
}

async function getShowtimeById(id) {
  const s = await showtimeRepo.findShowtimeById(id);
  if (!s) throw ApiError.notFound(`Showtime '${id}' not found`);
  return s;
}

module.exports = { listShowtimesByMovie, getShowtimeById };