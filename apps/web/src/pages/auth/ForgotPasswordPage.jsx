import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { AUTH_PREFIX, authRequest } from '@/features/auth/authRequest.js';

const schema = z.object({
  email: z.string().trim().email('Email không hợp lệ').max(254, 'Email tối đa 254 ký tự'),
});

export default function ForgotPasswordPage() {
  const [feedback, setFeedback] = useState(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  async function onSubmit({ email }) {
    setFeedback(null);
    try {
      await authRequest(`${AUTH_PREFIX}/forgot-password`, { body: { email } });
      setFeedback({
        message: 'Nếu email này đã đăng ký và xác thực, bạn sẽ nhận được liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư đến và thư rác.',
        error: false,
      });
    } catch (err) {
      setFeedback({ message: err.message || 'Không gửi được yêu cầu đặt lại mật khẩu', error: true });
    }
  }

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle><h1 className="text-2xl">Quên mật khẩu</h1></CardTitle>
        <CardDescription>Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            required
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
          </Button>
        </form>
        {feedback && (
          <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-destructive' : undefined}>
            {feedback.message}
          </p>
        )}
        <Link to="/login" className="text-sm text-primary hover:underline">Quay lại đăng nhập</Link>
      </CardContent>
    </Card>
  );
}
