import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { catalogApi } from './api.js';
import { readCatalogParams, vietnamDate } from './params.js';

export function movieCollectionOptions(filters = { sort: 'releaseDate:desc' }) {
  return {
    queryKey: ['movies', 'browse', filters],
    queryFn: ({ signal }) => catalogApi.movieCollection(filters, signal),
  };
}

export function moviePhase(movie, today = vietnamDate()) {
  return movie.releaseDate > today ? 'upcoming' : 'now';
}

export function useMovieBrowser() {
  const [search, setSearch] = useSearchParams();
  const parsed = readCatalogParams(search, 'movies');
  const view = search.get('view') === 'upcoming' ? 'upcoming' : 'now';
  const { page = 1, pageSize: _pageSize, ...filters } = parsed.query ?? {};
  const pageSize = 8;
  const collection = useQuery({
    ...movieCollectionOptions(filters),
    enabled: Boolean(parsed.query),
    placeholderData: keepPreviousData,
  });
  const rows = (collection.data ?? []).filter((movie) => moviePhase(movie) === view);
  const pagination = { page, pageSize, total: rows.length, totalPages: Math.ceil(rows.length / pageSize) };
  function update(patch) {
    setSearch((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === '') {
          next.delete(key);
        }
        else {
          next.set(key, value);
        }
      }
      return next;
    });
  }
  return {
    ...parsed, view, update, reset: () => setSearch({ view }),
    queryResult: { ...collection, data: collection.data ? { data: rows.slice((page - 1) * pageSize, page * pageSize), pagination } : undefined },
  };
}
