// Quy ước query key cho TanStack Query. Cả nhóm dùng chung file này để
// invalidate đúng cache, ví dụ sau khi đặt vé: invalidate queryKeys.showtimes.seats(id).
export const queryKeys = {
  movies: {
    all: ['movies'],
    list: (filters) => ['movies', 'list', filters],
    detail: (id) => ['movies', 'detail', id],
  },
  cinemas: {
    all: ['cinemas'],
    list: (filters) => ['cinemas', 'list', filters],
  },
  showtimes: {
    all: ['showtimes'],
    list: (filters) => ['showtimes', 'list', filters],
    detail: (id) => ['showtimes', 'detail', id],
    seats: (id) => ['showtimes', id, 'seats'],
  },
  bookings: {
    mine: (filters) => ['bookings', 'mine', filters],
    detail: (code) => ['bookings', 'detail', code],
  },
  users: {
    list: (filters) => ['users', 'list', filters],
  },
  reports: {
    summary: (params) => ['reports', 'summary', params],
    revenue: (params) => ['reports', 'revenue', params],
    topMovies: (params) => ['reports', 'top-movies', params],
  },
};