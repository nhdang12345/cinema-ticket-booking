import { createBrowserRouter, Outlet } from 'react-router';
import ErrorPage from './pages/ErrorPage.jsx';

// Mỗi trang được tách thành một bundle riêng (lazy) theo yêu cầu hiệu năng mục 3.3.
const page = (importer) => async () => ({ Component: (await importer()).default });

export const router = createBrowserRouter([
  {
    path: '/',
    Component: Outlet,
    ErrorBoundary: ErrorPage,
    children: [
      { index: true, lazy: page(() => import('./pages/HomePage.jsx')) },
      { path: '*', lazy: page(() => import('./pages/NotFoundPage.jsx')) },
    ],
  },
]);