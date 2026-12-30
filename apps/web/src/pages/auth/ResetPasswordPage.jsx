import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { newPasswordSchema } from '@/features/auth/passwordSchema.js';
import { readTokenFromHash } from '@/features/auth/verification.js';

const schema = z.object({
  newPassword: newPasswordSchema,
  confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
}).refine(({ newPassword, confirmPassword }) => newPassword === confirmPassword, {
  path: ['confirmPassword'],
  message: 'Mật khẩu xác nhận không khớp',
});

export default function ResetPasswordPage() {
  const { resetPassword } = useAuth();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => readTokenFromHash(hash));
  const [serverError, setServerError] = useState('');
  const [invalidLink, setInvalidLink] = useState(!/^[A-Za-z0-9_-]{43}$/.test(token ?? ''));
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (hash) navigate({ pathname, search }, { replace: true });
  }, [hash, pathname, search, navigate]);

  async function onSubmit({ newPassword }) {
    setServerError('');
    try {
      await resetPassword({ token, newPassword });
      toast.success('Đã đặt lại mật khẩu. Vui lòng đăng nhập lại.');
      navigate('/login', { replace: true });
    } catch (err) {
      if (err.code === 'INVALID_PASSWORD_RESET_TOKEN') {
        setInvalidLink(true);
      } else {
        setServerError(err.message || 'Không thể đặt lại mật khẩu');
      }
    }
  }

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle><h1 className="text-2xl">Đặt lại mật khẩu</h1></CardTitle>
        <CardDescription>Đặt mật khẩu mới cho tài khoản của bạn.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {invalidLink ? (
          <>
            <p role="alert" className="text-destructive">Liên kết không hợp lệ hoặc đã hết hạn.</p>
            <Link to="/forgot-password" className="text-sm text-primary hover:underline">
              Yêu cầu liên kết mới
            </Link>
          </>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {serverError && <p role="alert" className="text-destructive">{serverError}</p>}
            <FormField
              label="Mật khẩu mới"
              type="password"
              autoComplete="new-password"
              required
              error={errors.newPassword?.message}
              {...register('newPassword')}
            />
            <FormField
              label="Xác nhận mật khẩu mới"
              type="password"
              autoComplete="new-password"
              required
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Đang lưu…' : 'Đặt lại mật khẩu'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
