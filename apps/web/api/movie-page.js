import { finishMovieDetail, serveBuiltMovieDetail } from '../server/runtime.js';

const serve = serveBuiltMovieDetail(process.env.MOVIE_API_ORIGIN ?? 'https://cinema-api-ezfy.onrender.com');
const requestBase = 'http://localhost';

export default function moviePage(req, res) {
  // Vercel's rewrite forwards the captured movie ID to the function.
  if (!URL.canParse(req.url, requestBase)) {
    return finishMovieDetail(null, res);
  }
  const url = new URL(req.url, requestBase);
  const id = url.searchParams.get('movieId');
  if (!id) {
    return finishMovieDetail(null, res);
  }
  url.searchParams.delete('movieId');
  req.url = `/movies/${encodeURIComponent(id)}${url.search}`;
  return serve(req, res, (error) => finishMovieDetail(error, res));
}
