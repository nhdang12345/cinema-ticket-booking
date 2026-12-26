import { createBrowserRouter } from 'react-router';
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
      { path: 'profile', lazy: page(() => import('./pages/auth/ProfilePage.jsx')) },
      { path: 'change-password', lazy: page(() => import('./pages/auth/ChangePasswordPage.jsx')) },
      // TV2: { path: 'movies', lazy: page(() => import('./pages/movies/MovieListPage.jsx')) },
      // TV2: { path: 'showtimes', lazy: page(() => import('./pages/showtimes/ShowtimesPage.jsx')) },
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
    Component: AdminLayout,
    ErrorBoundary: ErrorPage,
    // TV1: thêm loader kiểm tra đăng nhập + vai trò (route guard) tại đây
    children: [
      { index: true, lazy: page(() => import('./pages/admin/DashboardPage.jsx')) },

      // TV1: { path: 'users', lazy: page(() => import('./pages/admin/UsersPage.jsx')) },
      // TV2: { path: 'cinemas', lazy: page(() => import('./pages/admin/CinemasPage.jsx')) },
      // TV2: { path: 'movies', lazy: page(() => import('./pages/admin/MoviesPage.jsx')) },
      // TV2: { path: 'showtimes', lazy: page(() => import('./pages/admin/ShowtimesPage.jsx')) },
      // TV2: { path: 'pricing', lazy: page(() => import('./pages/admin/PricingPage.jsx')) },
      { path: 'check-in', lazy: page(() => import('./pages/admin/CheckInPage.jsx')) },
    ],
  },
]);