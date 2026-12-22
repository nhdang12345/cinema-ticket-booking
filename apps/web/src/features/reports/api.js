import { api } from '@/lib/api.js';
import { mockRevenueByDay, mockSummary, mockTopMovies } from './mock.js';

// TODO(E4): đổi thành false khi đã có API /api/admin/reports/*, sau đó xóa mock.js.
export const USE_MOCK_REPORTS = true;

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 200));
const toQuery = ({ from, to, cinemaId }) => ({ from, to, cinemaId: cinemaId || undefined });
const get = (path, params) => api.get(path, { query: toQuery(params) }).then((res) => res.data);

export const reportsApi = {
  summary: (params) =>
    USE_MOCK_REPORTS ? delay(mockSummary(params)) : get('/admin/reports/summary', params),
  revenueByDay: (params) =>
    USE_MOCK_REPORTS ? delay(mockRevenueByDay(params)) : get('/admin/reports/revenue-by-day', params),
  topMovies: (params) =>
    USE_MOCK_REPORTS ? delay(mockTopMovies(params)) : get('/admin/reports/top-movies', params),
};