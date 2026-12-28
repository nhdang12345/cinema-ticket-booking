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

const RESEND_MESSAGE = 'Đã nhận yêu cầu gửi lại. Hãy kiểm tra hộp thư đến và thư rác.';

/** Form gửi lại email xác thực, dùng ở trang đăng ký và trang xác thực email. */
export function ResendVerificationForm({ defaultEmail = '', showEmailField = true }) {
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
      await resendVerification(email);
      setResult({ type: 'success', message: RESEND_MESSAGE });
    } catch (err) {
      setResult({ type: 'error', message: err.message || 'Không gửi lại được email, vui lòng thử lại sau' });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3">
      {showEmailField ? (
        <FormField
          label="Email đã đăng ký"
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          required
          error={errors.email?.message}
          {...register('email')}
        />
      ) : (
        <input type="hidden" {...register('email')} />
      )}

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
