import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { resendVerification } from './verification.js';

const schema = z.object({
  email: z.string().trim().email('Email không hợp lệ'),
});

const GENERIC_MESSAGE = 'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực. Vui lòng kiểm tra hộp thư.';

/** Form gửi lại email xác thực, dùng ở trang đăng ký và trang xác thực email. */
export function ResendVerificationForm({ defaultEmail = '' }) {
  const [result, setResult] = useState(null); // { type: 'success' | 'error', message }

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: defaultEmail },
  });

  const onSubmit = async ({ email }) => {
    setResult(null);
    try {
      const data = await resendVerification(email);
      setResult({ type: 'success', message: data?.message ?? GENERIC_MESSAGE });
    } catch (err) {
      setResult({ type: 'error', message: err.message || 'Không gửi lại được email, vui lòng thử lại sau' });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
      <FormField
        label="Email đã đăng ký"
        type="email"
        autoComplete="email"
        placeholder="name@example.com"
        required
        error={errors.email?.message}
        {...register('email')}
      />

      {result && (
        <p
          role={result.type === 'error' ? 'alert' : 'status'}
          className={result.type === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
        >
          {result.message}
        </p>
      )}

      <Button type="submit" variant="outline" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? 'Đang gửi...' : 'Gửi lại email xác thực'}
      </Button>
    </form>
  );
}
