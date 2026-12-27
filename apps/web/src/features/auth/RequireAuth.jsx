import { Link, Navigate, Outlet } from 'react-router';
import { useAuth } from './AuthContext.jsx';

export default function RequireAuth({ roles }) {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return <p role="status" className="px-4 py-8">Đang kiểm tra phiên đăng nhập…</p>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <section className="mx-auto max-w-lg space-y-3 px-4 py-8">
        <h1 className="text-xl font-semibold">Bạn không có quyền truy cập trang này</h1>
        <Link to="/" className="text-primary hover:underline">Về trang chủ</Link>
      </section>
    );
  }

  return <Outlet />;
}
