const movieRepo = require("../repositories/movie.repository");
const ApiError = require("../utils/apiError");

function listMovies() {
  return movieRepo.listMovies();
}

function getMovieById(id) {
  const m = movieRepo.findMovieById(id);
  if (!m) throw ApiError.notFound(`Movie '${id}' not found`);
  return m;
}

module.exports = { listMovies, getMovieById };