import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router';
import { vi } from 'vitest';
import HomePage from '@/pages/HomePage.jsx';
import MovieListPage from '@/pages/movies/MovieListPage.jsx';
import MovieDetailPage from '@/pages/movies/MovieDetailPage.jsx';
import MovieBookingPage from '@/pages/movies/MovieBookingPage.jsx';
import ShowtimesPage from '@/pages/showtimes/ShowtimesPage.jsx';
import MoviePhaseNav from '@/features/catalog/MoviePhaseNav.jsx';
import { vietnamDate } from '@/features/catalog/params.js';

export const movieId = '11111111-1111-4111-8111-111111111111';
export const cinemaId = '22222222-2222-4222-8222-222222222222';
export const genreId = '33333333-3333-4333-8333-333333333333';
export const movie = { id: movieId, title: 'Đêm Trăng', durationMinutes: 120, posterUrl: 'https://example.com/poster.jpg', releaseDate: '2020-01-01', genres: [{ id: genreId, name: 'Tâm lý' }], synopsis: 'Nội dung phim Đêm Trăng.', trailerUrl: null };
export const upcoming = { ...movie, id: '11111111-1111-4111-8111-222222222222', title: 'Hành Trình Mới', releaseDate: '2099-12-20' };
export const cinema = { id: cinemaId, name: 'Rạp Trung Tâm', address: '10 Nguyễn Huệ', city: 'TP.HCM' };
export const otherCinema = { ...cinema, id: '22222222-2222-4222-8222-333333333333', name: 'Rạp Thủ Đô', city: 'Hà Nội' };
export const day = vietnamDate(new Date(Date.now() + 86400000));
export const showtime = { id: '44444444-4444-4444-8444-444444444444', movieId, cinemaId, movie, cinema, room: { id: '55555555-5555-4555-8555-555555555555', name: 'Phòng 1' }, format: '2D', startsAt: new Date(`${day}T18:30:00+07:00`).toISOString(), endsAt: new Date(`${day}T20:30:00+07:00`).toISOString(), status: 'on_sale' };
export const list = (data, page = 1, totalPages = 1) => ({ data, pagination: { page, pageSize: 100, total: data.length * totalPages, totalPages } });
export const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const resources = [];

export function mockCatalog() {
  const environment = { requests: [] };
  environment.defaultHandler = (path) => {
    if (path === '/cinemas') { return response(list([cinema, otherCinema])); }
    if (path === '/genres') { return response(list(movie.genres)); }
    if (path === `/movies/${movieId}`) { return response({ data: movie }); }
    if (path === `/movies/${upcoming.id}`) { return response({ data: upcoming }); }
    if (path === '/showtimes') { return response(list([showtime])); }
    if (path === '/movies') { return response(list([movie, upcoming])); }
    throw new Error(`Unexpected request: ${path}`);
  };
  environment.handler = environment.defaultHandler;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, options = {}) => {
    const url = new URL(input);
    const path = url.pathname.replace(/^\/api/, '');
    environment.requests.push({ path, query: url.searchParams, signal: options.signal, method: options.method });
    return Promise.resolve(environment.handler(path, url.searchParams, options));
  });
  return environment;
}

function Shell() {
  const location = useLocation();
  return <><MoviePhaseNav /><output aria-label="Địa chỉ">{location.pathname}{location.search}</output><Outlet /></>;
}

export function renderPage(url = '/movies') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const router = createMemoryRouter([{ Component: Shell, children: [
    { path: '/', Component: HomePage }, { path: '/movies', Component: MovieListPage },
    { path: '/movies/:id', Component: MovieDetailPage }, { path: '/movies/:id/book', Component: MovieBookingPage },
    { path: '/showtimes', Component: ShowtimesPage },
  ] }], { initialEntries: [url] });
  resources.push({ client, router });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return router;
}

export function clearCatalog() {
  resources.splice(0).forEach(({ client, router }) => { router.dispose(); client.clear(); });
  vi.restoreAllMocks();
}
