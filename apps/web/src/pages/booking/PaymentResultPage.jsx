import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { useBookingResult } from '@/features/booking/hooks.js';
import { bookingErrorMessage } from '@/features/booking/messages.js';
import { settleBookingSession } from '@/features/booking/session.js';
import { formatDate, formatTime, formatVND } from '@/lib/format.js';

const RESULTS = {
  confirmed: { title: 'Đặt vé thành công' },
  payment_failed: { title: 'Thanh toán không thành công', text: 'Ghế đã được nhả. Bạn có thể chọn ghế và đặt lại.' },
  expired: {
    title: 'Đơn đã hết hạn thanh toán',
    text: 'Ghế đã được nhả. Nếu bạn đã bị trừ tiền, khoản tiền sẽ được hoàn lại khi hệ thống nhận được giao dịch.',
  },
  cancelled: { title: 'Đơn đã được hủy' },
};
const REFUNDS = {
  pending: 'Khoản thanh toán của bạn đang được hoàn lại.',
  refunded: 'Khoản thanh toán của bạn đã được hoàn lại.',
  failed: 'Chưa hoàn được tiền tự động. Vui lòng liên hệ rạp và cung cấp mã đặt vé.',
};

function Panel({ title, children }) {
  return (
    <section className="mx-auto max-w-lg space-y-4 py-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </section>
  );
}

function BookingSummary({ booking }) {
  const { showtime } = booking;
  const rows = [
    ['Phim', showtime.movieTitle],
    ['Rạp', `${showtime.cinemaName}, ${showtime.roomName}`],
    ['Suất chiếu', `${formatTime(showtime.startsAt)} ${formatDate(showtime.startsAt)}`],
    ['Ghế', booking.seats.map((seat) => seat.label).join(', ')],
    ['Tổng tiền', formatVND(booking.totalAmount)],
  ];
  return (
    <dl className="divide-y rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <dt className="text-sm text-muted-foreground">Mã đặt vé</dt>
        <dd className="font-mono text-lg font-bold tracking-widest">{booking.bookingCode}</dd>
      </div>
      {rows.map(([term, value]) => (
        <div key={term} className="flex flex-wrap justify-between gap-2 p-3">
          <dt className="text-sm text-muted-foreground">{term}</dt>
          <dd className="font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PaymentResultPage() {
  const [params] = useSearchParams();
  const bookingId = params.get('bookingId')?.toLowerCase() ?? '';
  const { user, isInitializing } = useAuth();
  const { query, saved, canCheck, polling, checkAgain } = useBookingResult({ bookingId, user, ready: !isInitializing });
  const booking = query.data;
  const pending = booking?.status === 'pending_payment';

  const settledShowtimeId = booking && !pending ? saved?.showtimeId : undefined;
  useEffect(() => {
    if (settledShowtimeId) settleBookingSession(settledShowtimeId);
  }, [settledShowtimeId]);

  if (!isInitializing && !canCheck) {
    return (
      <Panel title="Chưa xem được kết quả thanh toán">
        <p>Trình duyệt này không có thông tin của đơn. Hãy tra cứu bằng mã đặt vé và email để xem trạng thái.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link to="/tickets/lookup">Tra cứu vé</Link></Button>
          {!user && <Button asChild variant="outline"><Link to="/login">Đăng nhập</Link></Button>}
        </div>
      </Panel>
    );
  }
  if (query.isError) {
    return (
      <Panel title="Chưa kiểm tra được đơn">
        <p role="alert">
          {query.error.code === 'RATE_LIMITED'
            ? 'Bạn đã kiểm tra quá nhiều lần nên hệ thống tạm dừng cập nhật. Đơn không bị ảnh hưởng, vui lòng đợi ít phút rồi bấm Thử lại.'
            : bookingErrorMessage(query.error)}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button disabled={query.isFetching} onClick={checkAgain}>Thử lại</Button>
          <Button asChild variant="outline"><Link to="/tickets/lookup">Tra cứu vé</Link></Button>
        </div>
      </Panel>
    );
  }
  if (!booking) {
    return (
      <Panel title="Kết quả thanh toán">
        <p role="status">Đang kiểm tra đơn của bạn...</p>
        <Skeleton className="h-48" />
      </Panel>
    );
  }

  if (pending) {
    return (
      <Panel title="Đang chờ xác nhận thanh toán">
        <p role="status">
          {polling
            ? 'Hệ thống đang chờ kết quả từ cổng thanh toán. Trang này tự cập nhật.'
            : 'Chưa nhận được kết quả thanh toán. Nếu bạn đã trả tiền, vui lòng đợi thêm rồi kiểm tra lại.'}
        </p>
        <BookingSummary booking={booking} />
        <div className="flex flex-wrap gap-3">
          {!polling && <Button disabled={query.isFetching} onClick={checkAgain}>Kiểm tra lại</Button>}
          {saved && (
            <Button asChild variant="outline">
              <Link to={`/booking/${saved.showtimeId}`}>Quay lại thanh toán</Link>
            </Button>
          )}
        </div>
      </Panel>
    );
  }

  const { title, text } = RESULTS[booking.status];
  const refund = REFUNDS[booking.refundStatus];
  return (
    <Panel title={title}>
      <div role="status" className="space-y-2">
        {booking.status === 'confirmed' && (
          <p className="break-words">
            Vé đã gửi qua email {booking.maskedEmail ?? booking.contact.email}. Email có thể đến sau vài phút.
          </p>
        )}
        {text && !refund && <p>{text}</p>}
        {refund && <p className="font-medium">{refund}</p>}
      </div>
      <BookingSummary booking={booking} />
      <div className="flex flex-wrap gap-3">
        {booking.status !== 'confirmed' && (
          <Button asChild><Link to={`/booking/${booking.showtime.id}`}>Chọn lại ghế</Link></Button>
        )}
        <Button asChild variant="outline">
          {user?.role === 'customer'
            ? <Link to="/me/bookings">Vé của tôi</Link>
            : <Link to="/tickets/lookup">Tra cứu vé</Link>}
        </Button>
      </div>
    </Panel>
  );
}
