import { queryKeys } from '@/lib/query-keys.js';
import { allPages, catalogApi } from './api.js';

export function catalogQueryOptions(kind, query) {
  return {
    queryKey: queryKeys[kind].list(query),
    queryFn: ({ signal }) => catalogApi[kind](query, signal),
  };
}

export function movieShowtimeOptions(movieId) {
  return {
    queryKey: queryKeys.showtimes.list({ movieId, allPages: true }),
    queryFn: ({ signal }) => allPages('/showtimes', signal, { movieId }),
    enabled: Boolean(movieId),
  };
}
