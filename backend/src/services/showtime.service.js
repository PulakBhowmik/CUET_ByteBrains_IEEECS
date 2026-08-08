const movieRepo = require("../repositories/movie.repository");
const showtimeRepo = require("../repositories/showtime.repository");
const ApiError = require("../utils/apiError");

function listShowtimesByMovie(movieId) {
  if (!movieRepo.findMovieById(movieId)) {
    throw ApiError.notFound(`Movie '${movieId}' not found`);
  }
  return showtimeRepo.listShowtimesByMovie(movieId);
}

function getShowtimeById(id) {
  const s = showtimeRepo.findShowtimeById(id);
  if (!s) throw ApiError.notFound(`Showtime '${id}' not found`);
  return s;
}

module.exports = { listShowtimesByMovie, getShowtimeById };