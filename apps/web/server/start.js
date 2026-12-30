import { createServer } from 'node:http';
import { finishMovieDetail, serveBuiltMovieDetail } from './runtime.js';

const serve = serveBuiltMovieDetail(process.env.MOVIE_API_ORIGIN ?? 'http://localhost:4000');
const port = Number(process.env.PORT ?? 4174);
createServer((req, res) => serve(req, res, (error) => finishMovieDetail(error, res))).listen(port, '0.0.0.0');
