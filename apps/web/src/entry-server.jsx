import { QueryClient } from '@tanstack/react-query';
import { renderToString } from 'react-dom/server';
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from 'react-router';
import AppProviders from './AppProviders.jsx';
import { movieDetailPath, movieIdSchema, movieNotFound } from './features/catalog/movie-ssr.js';
import CustomerLayout from './layouts/CustomerLayout.jsx';
import { queryKeys } from './lib/query-keys.js';
import MovieDetailPage from './pages/movies/MovieDetailPage.jsx';

const { query, dataRoutes } = createStaticHandler([{
  path: '/',
  Component: CustomerLayout,
  children: [{ path: movieDetailPath, Component: MovieDetailPage }],
}]);

async function renderMovieDetail({ requestUrl, id, movie }) {
  const context = await query(new Request(requestUrl));
  const router = createStaticRouter(dataRoutes, context);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  if (movieIdSchema.safeParse(id).success) {
    client.setQueryData(queryKeys.movies.detail(id), movie);
  }
  return renderToString(
    <AppProviders client={client}>
      <StaticRouterProvider router={router} context={context} hydrate={false} />
    </AppProviders>,
  );
}

// The template replaces plain HTML text and an inert JSON script, which need different escaping.
const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const scriptJson = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');

export async function renderMovieRequest({ requestUrl, id, template, apiOrigin }) {
  let movie = null;
  if (movieIdSchema.safeParse(id).success) {
    try {
      const response = await fetch(new URL(`/api/movies/${id}`, apiOrigin), {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
      });
      if (response.ok) {
        movie = (await response.json()).data;
        if (!movie || typeof movie.title !== 'string') {
          return { status: 503, html: template };
        }
      } else if (response.status !== 404) {
        return { status: 503, html: template };
      }
    } catch {
      return { status: 503, html: template };
    }
  }

  const markup = await renderMovieDetail({ requestUrl, id, movie });
  const title = movie ? `${movie.title} | Cinema` : movieNotFound;
  const state = `<script id="movie-detail-state" type="application/json">${scriptJson({ id, movie })}</script>`;
  let html = template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace('<div id="root"></div>', () => `<div id="root">${markup}</div>${state}`);
  if (movie) {
    const synopsis = movie.synopsis.replace(/\s+/g, ' ').trim().slice(0, 200);
    const description = escapeHtml(synopsis);
    html = html.replace(/<meta name="description" content="[^"]*"\s*\/?>/, () => (
      `<meta name="description" content="${description}">\n`
      + `<meta property="og:title" content="${escapeHtml(title)}">\n`
      + `<meta property="og:description" content="${description}">\n`
      + `<meta property="og:image" content="${escapeHtml(movie.posterUrl)}">`
    ));
  }
  return { status: movie ? 200 : 404, html };
}
