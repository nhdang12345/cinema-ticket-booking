import { createBrowserRouter } from 'react-router';
import RequireAuth from './features/auth/RequireAuth.jsx';
import CustomerLayout from './layouts/CustomerLayout.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import ErrorPage from './pages/ErrorPage.jsx';

// Mỗi trang được tách thành một bundle riêng (lazy) theo yêu cầu hiệu năng mục 3.3.
const page = (importer) => async () => ({ Component: (await importer()).default });

export const router = createBrowserRouter([
  {
    path: '/',
    Component: CustomerLayout,
    ErrorBoundary: ErrorPage,
    children: [
      { index: true, lazy: page(() => import('./pages/HomePage.jsx')) },

      { path: 'login', lazy: page(() => import('./pages/auth/LoginPage.jsx')) },
      { path: 'register', lazy: page(() => import('./pages/auth/RegisterPage.jsx')) },
      { path: 'verify-email', lazy: page(() => import('./pages/auth/VerifyEmailPage.jsx')) },
      {
        element: <RequireAuth />,
        children: [
          { path: 'profile', lazy: page(() => import('./pages/auth/ProfilePage.jsx')) },
          { path: 'change-password', lazy: page(() => import('./pages/auth/ChangePasswordPage.jsx')) },
        ],
      },
      // TV2: { path: 'movies', lazy: page(() => import('./pages/movies/MovieListPage.jsx')) },
      // TV2: { path: 'showtimes', lazy: page(() => import('./pages/showtimes/ShowtimesPage.jsx')) },
      // TV3: { path: 'booking/:showtimeId', lazy: page(() => import('./pages/booking/BookingPage.jsx')) },
      // TV3: { path: 'tickets/lookup', lazy: page(() => import('./pages/booking/TicketLookupPage.jsx')) },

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
            ],
          },
          // Gắn guard theo quyền của từng trang khi thêm các route bên dưới.
          {
            element: <RequireAuth roles={['admin']} />,
            children: [
              { path: 'users', lazy: page(() => import('./pages/admin/UsersPage.jsx')) },
            ],
          },
          // TV2: { path: 'cinemas', lazy: page(() => import('./pages/admin/CinemasPage.jsx')) },
          // TV2: { path: 'movies', lazy: page(() => import('./pages/admin/MoviesPage.jsx')) },
          // TV2: { path: 'showtimes', lazy: page(() => import('./pages/admin/ShowtimesPage.jsx')) },
          // TV2: { path: 'pricing', lazy: page(() => import('./pages/admin/PricingPage.jsx')) },
          // TV3: { path: 'check-in', lazy: page(() => import('./pages/admin/CheckInPage.jsx')) },
        ],
      },
    ],
  },
]);