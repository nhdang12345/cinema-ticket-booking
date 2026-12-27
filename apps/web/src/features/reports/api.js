import { api } from '@/lib/api.js';

const report = (path) => ({ from, to, cinemaId }) =>
  api.get(`/admin/reports/${path}`, { query: { from, to, cinemaId: cinemaId || undefined } }).then((res) => res.data);

export const reportsApi = {
  summary: report('summary'),
  revenueByDay: report('revenue-by-day'),
  topMovies: report('top-movies'),
  byCinema: report('by-cinema'),
};
