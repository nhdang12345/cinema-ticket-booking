import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { openCheckout, ticketsApi } from '@/features/tickets/api.js';
import { BookingDetails } from '@/features/tickets/BookingDetails.jsx';
import { CancelBookingButton } from '@/features/tickets/CancelBookingButton.jsx';
import { CustomerOnly } from '@/features/tickets/CustomerOnly.jsx';
import { PageLoading, QueryError } from '@/features/tickets/Feedback.jsx';
import { toastError } from '@/lib/errors.js';
import { queryKeys } from '@/lib/query-keys.js';

function BookingDetail({ bookingId }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const booking = useQuery({
    queryKey: [...queryKeys.bookings.detail(bookingId), user.id],
    queryFn: () => ticketsApi.myBooking(bookingId),
    staleTime: 0,
  });
  // Lỗi 409 nghĩa là trạng thái đơn đã đổi, nên thất bại cũng tải lại.
  const reload = () => queryClient.invalidateQueries({ queryKey: ['bookings'] });

  const cancel = useMutation({
    mutationFn: () => ticketsApi.cancelMine(bookingId),
    onSuccess: () => toast.success('Đã hủy đơn đặt vé'),
    onError: toastError,
    onSettled: reload,
  });
  const pay = useMutation({
    mutationFn: () => ticketsApi.createPaymentSession(bookingId),
    onSuccess: (session) => openCheckout(session.checkoutUrl),
    onError: (error) => {
      toastError(error);
      reload();
    },
  });

  if (booking.isPending) return <PageLoading />;
  if (booking.isError) return <QueryError query={booking} />;

  const busy = cancel.isPending || pay.isPending;
  const canPay = booking.data.status === 'pending_payment';
  return (
    <BookingDetails booking={booking.data}>
      {(canPay || booking.data.canCancel) && (
        <div className="flex flex-wrap gap-3">
          {canPay && (
            <Button onClick={() => pay.mutate()} disabled={busy}>
              {pay.isPending ? 'Đang mở trang thanh toán...' : 'Thanh toán tiếp'}
            </Button>
          )}
          {booking.data.canCancel && (
            <CancelBookingButton
              booking={booking.data}
              isPending={cancel.isPending}
              disabled={busy}
              onConfirm={() => cancel.mutate()}
            />
          )}
        </div>
      )}
    </BookingDetails>
  );
}

export default function MyBookingDetailPage() {
  const { bookingId } = useParams();
  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <Link to="/me/bookings" className="text-sm underline underline-offset-4">
          Quay lại Vé của tôi
        </Link>
        <h1 className="text-2xl font-bold">Chi tiết đơn đặt vé</h1>
      </header>
      <CustomerOnly>
        <BookingDetail key={bookingId} bookingId={bookingId} />
      </CustomerOnly>
    </section>
  );
}
