const movieRepo = require("../repositories/movie.repository");
const ApiError = require("../utils/apiError");

async function listMovies() {
  return movieRepo.listMovies();
}

async function getMovieById(id) {
  const m = await movieRepo.findMovieById(id);
  if (!m) throw ApiError.notFound(`Movie '${id}' not found`);
  return m;
}

module.exports = { listMovies, getMovieById };