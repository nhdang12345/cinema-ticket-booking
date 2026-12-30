import { queryClient } from '@/lib/query-client.js';
import { hasShowtimeSearch, readCatalogParams } from './params.js';
import { catalogQueryOptions } from './queries.js';
import { movieCollectionOptions } from './browse.js';

export function createCatalogLoader(kind, { client = queryClient, query: fixedQuery } = {}) {
  return ({ request }) => {
    const query = fixedQuery ?? readCatalogParams(new URL(request.url).searchParams, kind).query;
    if (query && (kind !== 'showtimes' || hasShowtimeSearch(query))) {
      // Start loading before the page mounts; useQuery shares the same request and cache.
      // prefetchQuery handles failures so the page can display its retry control.
      void client.prefetchQuery(catalogQueryOptions(kind, query));
    }
    return null;
  };
}

export function createMovieBrowserLoader({ client = queryClient, home = false } = {}) {
  return ({ request }) => {
    const query = home ? { sort: 'releaseDate:desc' } : readCatalogParams(new URL(request.url).searchParams, 'movies').query;
    if (query) {
      const { page, pageSize, ...filters } = query;
      void client.prefetchQuery(movieCollectionOptions(filters));
    }
    return null;
  };
}

export const homeLoader = createMovieBrowserLoader({ home: true });
export const movieListLoader = createMovieBrowserLoader();
export const showtimesLoader = createCatalogLoader('showtimes');
