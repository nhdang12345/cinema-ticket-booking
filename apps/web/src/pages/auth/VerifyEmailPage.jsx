import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ResendVerificationForm } from '@/features/auth/ResendVerificationForm.jsx';
import { readTokenFromHash, verifyEmail } from '@/features/auth/verification.js';

const CONTENT = {
  verifying: { title: 'Đang xác thực email', description: 'Vui lòng chờ trong giây lát...' },
  success: { title: 'Email đã được xác thực', description: 'Tài khoản của bạn đã sẵn sàng. Bạn có thể đăng nhập để đặt vé.' },
  already: { title: 'Email đã được xác thực trước đó', description: 'Bạn không cần xác thực lại. Hãy đăng nhập để tiếp tục.' },
  invalid: {
    title: 'Liên kết không hợp lệ hoặc đã hết hạn',
    description: 'Liên kết xác thực chỉ dùng được một lần và có hạn sử dụng. Nhập email để nhận liên kết mới.',
  },
  missing: {
    title: 'Thiếu liên kết xác thực',
    description: 'Hãy mở đúng liên kết trong email, hoặc nhập email để nhận liên kết mới.',
  },
  error: { title: 'Không kết nối được máy chủ', description: 'Đã có lỗi khi xác thực email. Vui lòng thử lại.' },
};

export default function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  // Đọc token một lần rồi xóa khỏi URL để không còn trong lịch sử trình duyệt
  const [token] = useState(() => readTokenFromHash(location.hash));
  const [status, setStatus] = useState(token ? 'verifying' : 'missing');
  const started = useRef(false);

  const runVerification = async () => {
    setStatus('verifying');
    try {
      const data = await verifyEmail(token);
      setStatus(data?.alreadyVerified ? 'already' : 'success');
    } catch (err) {
      setStatus(err?.status === 400 ? 'invalid' : 'error');
    }
  };

  useEffect(() => {
    if (location.hash) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true });
    }
    // StrictMode chạy effect hai lần ở dev: chỉ gọi API một lần
    if (!token || started.current) return;
    started.current = true;
    runVerification();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { title, description } = CONTENT[status];
  const verified = status === 'success' || status === 'already';

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">
            <h1>{title}</h1>
          </CardTitle>
          <CardDescription role="status" aria-live="polite">
            {description}
          </CardDescription>
        </CardHeader>

        {(status === 'invalid' || status === 'missing') && (
          <CardContent>
            <ResendVerificationForm />
          </CardContent>
        )}

        <CardFooter className="flex flex-col gap-3 pt-4">
          {verified && (
            <Button asChild className="w-full">
              <Link to="/login">Đăng nhập</Link>
            </Button>
          )}
          {status === 'error' && (
            <Button type="button" className="w-full" onClick={runVerification}>
              Thử lại
            </Button>
          )}
          {!verified && (
            <Link to="/" className="text-center text-sm font-medium text-primary underline-offset-4 hover:underline">
              Về trang chủ
            </Link>
          )}
        </CardFooter>
      </Card>
    </div>
  );
}
