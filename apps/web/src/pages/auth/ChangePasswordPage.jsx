import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { newPasswordSchema } from '@/features/auth/passwordSchema.js';

const schema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128, 'Mật khẩu hiện tại tối đa 128 ký tự'),
  newPassword: newPasswordSchema,
  confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
}).refine(({ newPassword, confirmPassword }) => newPassword === confirmPassword, {
  path: ['confirmPassword'],
  message: 'Mật khẩu xác nhận không khớp',
});

export default function ChangePasswordPage() {
  const { isInitializing, isAuthenticated, changePassword } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  async function onSubmit({ currentPassword, newPassword }) {
    setServerError('');
    try {
      await changePassword({ currentPassword, newPassword });
      toast.success('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');
      navigate('/login', { replace: true });
    } catch (err) {
      setServerError(err.message || 'Không thể đổi mật khẩu');
    }
  }

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="text-2xl">Đổi mật khẩu</CardTitle>
      </CardHeader>
      <CardContent>
        {isInitializing ? (
          <p role="status">Đang kiểm tra phiên đăng nhập…</p>
        ) : !isAuthenticated ? (
          <Link to="/login" className="text-primary hover:underline">Đăng nhập để đổi mật khẩu</Link>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {serverError && <p role="alert" className="text-destructive">{serverError}</p>}
            <FormField
              label="Mật khẩu hiện tại"
              type="password"
              autoComplete="current-password"
              required
              error={errors.currentPassword?.message}
              {...register('currentPassword')}
            />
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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
