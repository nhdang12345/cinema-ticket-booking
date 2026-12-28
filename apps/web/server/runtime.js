import { readFile } from 'node:fs/promises';
import { createMovieDetailHandler } from './movie-detail.js';

export function serveBuiltMovieDetail(apiOrigin) {
  return createMovieDetailHandler({
    apiOrigin,
    loadTemplate: () => readFile(new URL('../dist/index.html', import.meta.url), 'utf8'),
    loadRenderer: () => import('./dist/entry-server.js'),
  });
}

export function finishMovieDetail(err, res) {
  if (err) {
    console.error('Movie detail rendering failed:', err.message);
  }
  res.statusCode = err ? 500 : 404;
  res.setHeader('Cache-Control', 'no-store');
  res.end(err ? 'Không tải được trang chi tiết phim.' : 'Không tìm thấy trang.');
}
