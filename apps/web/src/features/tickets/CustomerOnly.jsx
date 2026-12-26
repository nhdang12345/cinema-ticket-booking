import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { PageLoading } from './Feedback.jsx';

/** Chờ khôi phục phiên rồi mới quyết định, để F5 không bị hiện nhầm là chưa đăng nhập. */
export function CustomerOnly({ children }) {
  const { user, isInitializing } = useAuth();

  if (isInitializing) return <PageLoading />;
  if (!user) {
    return (
      <div className="space-y-3">
        <p>Vui lòng đăng nhập để xem vé của bạn.</p>
        <Button asChild>
          <Link to="/login">Đăng nhập</Link>
        </Button>
        <p className="text-sm">
          Đặt vé không dùng tài khoản?{' '}
          <Link to="/tickets/lookup" className="underline underline-offset-4">
            Tra cứu vé
          </Link>
        </p>
      </div>
    );
  }
  if (user.role !== 'customer') return <p>Trang này chỉ dành cho tài khoản khách hàng.</p>;
  return children;
}
