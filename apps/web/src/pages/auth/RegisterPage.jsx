import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { newPasswordSchema } from '@/features/auth/passwordSchema.js';
import { ResendVerificationForm } from '@/features/auth/ResendVerificationForm.jsx';

const registerSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(150, 'Họ tên tối đa 150 ký tự'),
    email: z.string().trim().email('Email không hợp lệ').max(254, 'Email tối đa 254 ký tự'),
    phone: z.string().trim().max(20, 'Số điện thoại tối đa 20 ký tự').optional(),
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

export default function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const [serverError, setServerError] = useState('');
  // { email, emailSent } sau khi đăng ký thành công
  const [registered, setRegistered] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', phone: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const data = await registerAccount({
        fullName: values.fullName,
        email: values.email,
        phone: values.phone || undefined,
        password: values.password,
      });
      toast.success('Đăng ký thành công');
      setRegistered({ email: data?.user?.email ?? values.email, emailSent: data?.emailSent });
    } catch (err) {
      setServerError(err.message || 'Đăng ký thất bại');
    }
  };

  if (registered) {
    return <RegisteredNotice {...registered} />;
  }

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Đăng ký tài khoản</CardTitle>
          <CardDescription>Tạo tài khoản khách hàng để đặt vé và theo dõi lịch sử</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <CardContent className="space-y-4 pb-5">
            {serverError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {serverError}
              </div>
            )}

            <FormField
              label="Họ và tên"
              autoComplete="name"
              placeholder="Nguyễn Văn A"
              required
              error={errors.fullName?.message}
              {...register('fullName')}
            />

            <FormField
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              required
              error={errors.email?.message}
              {...register('email')}
            />

            <FormField
              label="Số điện thoại"
              type="tel"
              autoComplete="tel"
              placeholder="0901234567"
              error={errors.phone?.message}
              {...register('phone')}
            />

            <FormField
              label="Mật khẩu"
              type="password"
              autoComplete="new-password"
              placeholder="Ít nhất 8 ký tự"
              required
              error={errors.password?.message}
              {...register('password')}
            />

            <FormField
              label="Xác nhận mật khẩu"
              type="password"
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu"
              required
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
          </CardContent>

          <CardFooter className="flex flex-col gap-3 pt-4">
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? 'Đang tạo tài khoản...' : 'Đăng ký'}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              Đã có tài khoản?{' '}
              <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
                Đăng nhập
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

/** Màn hình sau khi đăng ký: báo đã gửi email xác thực, hoặc cho gửi lại nếu chưa gửi được. */
function RegisteredNotice({ email, emailSent }) {
  const failed = !emailSent;

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center py-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">
            <h1>{failed ? 'Chưa gửi được email xác thực' : 'Kiểm tra email của bạn'}</h1>
          </CardTitle>
          <CardDescription role="status">
            {failed
              ? `Tài khoản đã được tạo, nhưng chưa gửi được email xác thực đến ${email}.`
              : `Đã gửi liên kết xác thực đến ${email}. Hãy kiểm tra hộp thư đến và thư rác.`}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {failed ? 'Hãy đợi 1 phút rồi bấm gửi lại.' : 'Chưa thấy email? Hãy đợi 1 phút rồi gửi lại.'}
          </p>
          <ResendVerificationForm defaultEmail={email} showEmailField={false} />
        </CardContent>

        <CardFooter className="flex flex-col gap-3 pt-4">
          <Button asChild className="w-full">
            <Link to="/login">Đăng nhập</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
