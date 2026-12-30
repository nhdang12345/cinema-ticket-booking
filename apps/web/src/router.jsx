import RequireAuth from './features/auth/RequireAuth.jsx';
import CustomerLayout from './layouts/CustomerLayout.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import ErrorPage from './pages/ErrorPage.jsx';
import { movieDetailPath } from './features/catalog/movie-ssr.js';

// Mỗi trang được tách thành một bundle riêng (lazy) theo yêu cầu hiệu năng mục 3.3.
const page = (importer, loadLoader) => async () => {
  const [{ default: Component }, loader] = await Promise.all([importer(), loadLoader?.()]);
  return { Component, ...(loader && { loader }) };
};
const catalogLoaders = () => import('./features/catalog/loaders.js');
const movieDetailRoute = { path: movieDetailPath, lazy: page(() => import('./pages/movies/MovieDetailPage.jsx')) };
const routeLoading = <p role="status" className="p-6 text-muted-foreground">Đang mở trang…</p>;

export const routes = [
  {
    path: '/',
    Component: CustomerLayout,
    ErrorBoundary: ErrorPage,
    hydrateFallbackElement: routeLoading,
    children: [
      { index: true, lazy: page(() => import('./pages/HomePage.jsx'), async () => (await catalogLoaders()).homeLoader) },

      { path: 'login', lazy: page(() => import('./pages/auth/LoginPage.jsx')) },
      { path: 'register', lazy: page(() => import('./pages/auth/RegisterPage.jsx')) },
      { path: 'forgot-password', lazy: page(() => import('./pages/auth/ForgotPasswordPage.jsx')) },
      { path: 'reset-password', lazy: page(() => import('./pages/auth/ResetPasswordPage.jsx')) },
      { path: 'verify-email', lazy: page(() => import('./pages/auth/VerifyEmailPage.jsx')) },
      {
        element: <RequireAuth />,
        children: [
          { path: 'profile', lazy: page(() => import('./pages/auth/ProfilePage.jsx')) },
          { path: 'change-password', lazy: page(() => import('./pages/auth/ChangePasswordPage.jsx')) },
        ],
      },
      { path: 'movies', lazy: page(() => import('./pages/movies/MovieListPage.jsx'), async () => (await catalogLoaders()).movieListLoader) },
      movieDetailRoute,
      { path: 'movies/:id/book', lazy: page(() => import('./pages/movies/MovieBookingPage.jsx')) },
      { path: 'showtimes', lazy: page(() => import('./pages/showtimes/ShowtimesPage.jsx'), async () => (await catalogLoaders()).showtimesLoader) },
      { path: 'booking/payment-result', lazy: page(() => import('./pages/booking/PaymentResultPage.jsx')) },
      { path: 'booking/:showtimeId', lazy: page(() => import('./pages/booking/BookingPage.jsx')) },
      { path: 'tickets/lookup', lazy: page(() => import('./pages/tickets/TicketLookupPage.jsx')) },
      { path: 'me/bookings', lazy: page(() => import('./pages/tickets/MyBookingsPage.jsx')) },
      { path: 'me/bookings/:bookingId', lazy: page(() => import('./pages/tickets/MyBookingDetailPage.jsx')) },

      { path: '*', lazy: page(() => import('./pages/NotFoundPage.jsx')) },
    ],
  },
  {
    path: '/admin',
    element: <RequireAuth roles={['admin', 'manager', 'staff']} />,
    ErrorBoundary: ErrorPage,
    children: [
      {
        Component: AdminLayout,
        children: [
          {
            element: <RequireAuth roles={['admin', 'manager']} />,
            children: [
              { index: true, lazy: page(() => import('./pages/admin/DashboardPage.jsx')) },
              { path: 'cinemas', lazy: page(() => import('./pages/admin/CinemasPage.jsx')) },
              { path: 'showtimes', lazy: page(() => import('./pages/admin/ShowtimesPage.jsx')) },
            ],
          },
          // Gắn guard theo quyền của từng trang khi thêm các route bên dưới.
          {
            element: <RequireAuth roles={['admin']} />,
            children: [
              { path: 'users', lazy: page(() => import('./pages/admin/UsersPage.jsx')) },
              { path: 'movies', lazy: page(() => import('./pages/admin/MoviesPage.jsx')) },
              { path: 'pricing', lazy: page(() => import('./pages/admin/PricingPage.jsx')) },
            ],
          },
          // Mọi vai trò quản trị, kể cả staff, đều soát vé được.
          { path: 'check-in', lazy: page(() => import('./pages/admin/CheckInPage.jsx')) },
        ],
      },
    ],
  },
];
export async function loadMovieDetailRoutes() {
  const { lazy, ...route } = movieDetailRoute;
  const loaded = { ...route, ...await lazy() };
  return routes.map((parent) => parent.path === '/'
    ? { ...parent, children: parent.children.map((child) => child === movieDetailRoute ? loaded : child) }
    : parent);
}
