// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import moviePage from '../api/movie-page.js';
import { createMovieDetailHandler } from '../server/movie-detail.js';
import { renderMovieRequest } from '../src/entry-server.jsx';

const id = '93000000-0000-4000-8000-000000000009';
const title = 'Phim & "</title><script>alert(1)</script>';
const movie = {
  id, title, synopsis: 'Nội dung </script><script>alert(1)</script>',
  posterUrl: 'https://example.com/poster.jpg', trailerUrl: null,
  releaseDate: '2021-08-13', durationMinutes: 115, genres: [{ name: 'Phiêu lưu' }],
};
const template = '<head><title>Cinema</title><meta name="description" content="Cinema" /></head><div id="root"></div>';
const render = (movieId = id) => renderMovieRequest({
  requestUrl: `http://localhost/movies/${movieId}`, id: movieId,
  template, apiOrigin: 'http://localhost:4000',
});

afterEach(() => vi.unstubAllGlobals());

describe('movie detail SSR', () => {
  it('passes an unparseable URL to the next handler and still serves a subsequent request', async () => {
    const next = vi.fn();
    const loadTemplate = vi.fn().mockResolvedValue(template);
    const loadRenderer = vi.fn();
    const handler = createMovieDetailHandler({ loadTemplate, loadRenderer, apiOrigin: 'http://localhost:4000' });
    const response = { setHeader: vi.fn(), end: vi.fn() };

    await handler({ url: 'http://', method: 'GET' }, response, next);
    expect(next).toHaveBeenCalledExactlyOnceWith();
    expect(loadTemplate).not.toHaveBeenCalled();
    expect(response.end).not.toHaveBeenCalled();

    await handler({ url: `/movies/${id}?render=csr`, method: 'GET' }, response, next);
    expect(response.statusCode).toBe(200);
    expect(response.end).toHaveBeenCalledExactlyOnceWith(template);
    expect(loadRenderer).not.toHaveBeenCalled();
  });

  it('returns 404 for an unparseable URL in the Vercel adapter', () => {
    const response = { setHeader: vi.fn(), end: vi.fn() };
    moviePage({ url: 'http://', method: 'GET' }, response);
    expect(response.statusCode).toBe(404);
    expect(response.end).toHaveBeenCalledOnce();
  });

  it('includes the movie in HTML and escapes the head, visible copy and hydration JSON', async () => {
    const fetchMovie = vi.fn(async () => Response.json({ data: movie }));
    vi.stubGlobal('fetch', fetchMovie);
    const { status, html } = await render();

    expect(status).toBe(200);
    expect(fetchMovie).toHaveBeenCalledExactlyOnceWith(new URL(`http://localhost:4000/api/movies/${id}`),
      expect.objectContaining({ headers: { Accept: 'application/json' }, redirect: 'error' }));
    expect(html).toContain('<h1');
    expect(html).toContain(`href="/movies/${id}/book"`);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    const [, state] = html.match(/id="movie-detail-state" type="application\/json">([^<]+)<\/script>/);
    expect(JSON.parse(state)).toEqual({ id, movie });
  });

  it('renders a 404 and never fetches an invalid movie ID', async () => {
    const fetchMovie = vi.fn();
    vi.stubGlobal('fetch', fetchMovie);
    const result = await render('not-a-uuid');
    expect(result.status).toBe(404);
    expect(result.html).toContain('Không tìm thấy thông tin phim');
    expect(fetchMovie).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing film and 503 with a CSR fallback for upstream failure', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new TypeError('Connection refused')));
    const missing = await render();
    expect(missing.status).toBe(404);
    expect(missing.html).toContain('"movie":null');
    expect(await render()).toEqual({ status: 503, html: template });
  });
});
