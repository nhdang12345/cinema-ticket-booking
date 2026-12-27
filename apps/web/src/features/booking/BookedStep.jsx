import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { formatVND } from '@/lib/format.js';

export function BookedStep({ booking, email, busy, onPay }) {
  return (
    <div className="space-y-5">
      <div className="rounded-lg border-2 border-primary p-4 text-center">
        <p className="text-sm">Mã đặt vé của bạn</p>
        <p className="font-mono text-2xl font-bold tracking-widest break-all select-all sm:text-3xl">
          {booking.bookingCode}
        </p>
      </div>
      <p className="text-sm break-words">
        Hãy lưu lại mã này. Bạn cần mã cùng email {email} để{' '}
        <Link to="/tickets/lookup" className="font-medium underline underline-offset-4">tra cứu vé</Link>.
      </p>
      <p>Ghế: {booking.seatLabels.join(', ')}</p>
      <p className="text-lg font-semibold">Cần thanh toán: {formatVND(booking.totalAmount)}</p>
      <Button className="h-11 px-5" disabled={busy} onClick={onPay}>
        {busy ? 'Đang mở trang thanh toán...' : 'Thanh toán'}
      </Button>
    </div>
  );
}
