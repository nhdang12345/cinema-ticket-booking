import { api } from '@/lib/api.js';

export async function allPages(path, signal, filters = {}) {
  const rows = [];
  let page = 1;
  let totalPages;
  do {
    const response = await api.get(path, { query: { ...filters, page, pageSize: 100 }, signal });
    rows.push(...response.data);
    totalPages = response.pagination.totalPages;
    page += 1;
  } while (page <= totalPages);
  return rows;
}

export const catalogApi = {
  movies: (query, signal) => api.get('/movies', { query, signal }),
  showtimes: (query, signal) => api.get('/showtimes', { query, signal }),
  cinemas: (signal) => allPages('/cinemas', signal),
  genres: (signal) => allPages('/genres', signal),
  movie: (id, signal) => api.get(`/movies/${id}`, { signal }).then((response) => response.data),
  movieCollection: (filters, signal) => allPages('/movies', signal, filters),
};
