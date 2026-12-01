import { createBrowserRouter, Link, Outlet } from 'react-router';

function RootLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white">
        <nav className="mx-auto flex max-w-6xl items-center gap-4 p-4">
          <Link to="/" className="font-bold">
            Cinema
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <Outlet />
      </main>
    </div>
  );
}

// Mỗi trang tách bundle riêng bằng `lazy` (yêu cầu hiệu năng mục 3.3).
export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, lazy: async () => ({ Component: (await import('./pages/HomePage.jsx')).default }) },
      { path: '*', lazy: async () => ({ Component: (await import('./pages/NotFoundPage.jsx')).default }) },
    ],
  },
]);
