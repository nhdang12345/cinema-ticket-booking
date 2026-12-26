import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { ticketsApi } from '@/features/tickets/api.js';
import { BookingDetails } from '@/features/tickets/BookingDetails.jsx';
import { CancelBookingButton } from '@/features/tickets/CancelBookingButton.jsx';
import { ErrorAlert } from '@/features/tickets/Feedback.jsx';
import { getErrorMessage } from '@/lib/errors.js';

const lookupSchema = z.object({
  bookingCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-HJKMNP-TV-Z]{10}$/, 'Mã đặt chỗ không đúng, mã gồm 10 chữ cái và chữ số'),
  email: z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ')),
});

// Mã đặt chỗ và email chỉ nằm trong state của trang: không lên URL, không lưu storage.
export default function TicketLookupPage() {
  const [result, setResult] = useState(null); // { booking, credentials }
  const [error, setError] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const headingRef = useRef(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(lookupSchema), defaultValues: { bookingCode: '', email: '' } });

  // Đưa focus tới kết quả sau khi tra cứu hoặc hủy xong
  useEffect(() => {
    if (result) headingRef.current?.focus();
  }, [result]);

  const onSubmit = async (credentials) => {
    setResult(null);
    setError('');
    try {
      setResult({ booking: await ticketsApi.lookup(credentials), credentials });
    } catch (err) {
      setError(
        err.status === 404
          ? 'Không tìm thấy đơn đặt vé. Vui lòng kiểm tra lại mã đặt chỗ và email.'
          : getErrorMessage(err),
      );
    }
  };

  const onCancel = async () => {
    setError('');
    setIsCancelling(true);
    try {
      const { status, refundStatus } = await ticketsApi.cancelGuest(result.credentials);
      setResult({
        ...result,
        booking: {
          ...result.booking,
          status,
          refundStatus,
          canCancel: false,
          tickets: result.booking.tickets.map((ticket) => ({ ...ticket, status: 'void' })),
        },
      });
      toast.success('Đã hủy đơn đặt vé');
    } catch (err) {
      // Đơn vừa tra cứu được mà hủy lại báo 404: đơn thuộc về một tài khoản.
      if (err.status === 404) {
        setError('Không hủy được đơn này tại đây.');
        setResult({ ...result, booking: { ...result.booking, canCancel: false } });
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">Tra cứu vé</h1>
        <p className="text-muted-foreground">Nhập mã đặt chỗ và email đã dùng khi đặt vé.</p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 rounded-lg border bg-card p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Mã đặt chỗ"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            error={errors.bookingCode?.message}
            {...register('bookingCode')}
          />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            required
            error={errors.email?.message}
            {...register('email')}
          />
        </div>
        <Button type="submit" className="w-full sm:w-auto" disabled={isSubmitting || isCancelling}>
          {isSubmitting ? 'Đang tra cứu...' : 'Tra cứu'}
        </Button>
      </form>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      {result && (
        <BookingDetails booking={result.booking} headingRef={headingRef}>
          {result.booking.canCancel && (
            <CancelBookingButton booking={result.booking} isPending={isCancelling} onConfirm={onCancel} />
          )}
          {/* API không cho biết đơn có thuộc tài khoản hay không, nên chỉ hướng dẫn chung */}
          {!result.booking.canCancel && ['pending_payment', 'confirmed'].includes(result.booking.status) && (
            <p className="text-sm">
              Không thể hủy đơn này tại đây. Nếu đặt vé bằng tài khoản, vui lòng đăng nhập và xem đơn trong{' '}
              <Link to="/me/bookings" className="font-medium underline underline-offset-4">
                Vé của tôi
              </Link>
              .
            </p>
          )}
        </BookingDetails>
      )}
    </section>
  );
}
