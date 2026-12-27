import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { queryKeys } from '@/lib/query-keys.js';
import { catalogApi } from './api.js';
import { catalogSearch, readCatalogParams } from './params.js';
import { catalogQueryOptions } from './queries.js';

export function useCatalogParams(kind) {
  const [params, setParams] = useSearchParams();
  const parsed = readCatalogParams(params, kind);
  return {
    ...parsed,
    apply: (values) => setParams(catalogSearch(values, kind)),
    reset: () => setParams({}),
    setPage: (page) => setParams(catalogSearch({ ...parsed.values, page }, kind)),
  };
}

export function useCatalogList(kind, query) {
  return useQuery({
    ...catalogQueryOptions(kind, query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
  });
}

export function useCinemas() {
  return useQuery({
    queryKey: queryKeys.cinemas.list({ allPages: true }),
    queryFn: ({ signal }) => catalogApi.cinemas(signal),
  });
}

export function useGenres(enabled = true) {
  return useQuery({
    queryKey: ['genres', 'list', { allPages: true }],
    queryFn: ({ signal }) => catalogApi.genres(signal),
    enabled,
  });
}

export function useMovie(id) {
  return useQuery({
    queryKey: queryKeys.movies.detail(id),
    queryFn: ({ signal }) => catalogApi.movie(id, signal),
    enabled: Boolean(id),
  });
}
