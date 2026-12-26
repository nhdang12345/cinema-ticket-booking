import { formatVND } from '@/lib/format.js';
import { BOOKING_STATUS, REFUND_STATUS, SEAT_TYPE, TICKET_STATUS, formatDateTime } from './labels.js';
import { StatusBadge } from './StatusBadge.jsx';

function Info({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

function PriceRow({ label, amount, strong }) {
  return (
    <li className={`flex justify-between gap-4 py-2 ${strong ? 'font-semibold' : ''}`}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{formatVND(amount)}</span>
    </li>
  );
}

/** Dùng chung cho trang tra cứu (email đã che) và trang chi tiết của khách. */
export function BookingDetails({ booking, headingRef, children }) {
  const { showtime, contact } = booking;

  return (
    <article className="space-y-6 rounded-lg border bg-card p-4 md:p-6">
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold break-words">
        {showtime.movieTitle}
      </h2>

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Info label="Mã đặt chỗ">
          <span className="font-mono">{booking.bookingCode}</span>
        </Info>
        <Info label="Trạng thái đơn">
          <StatusBadge statuses={BOOKING_STATUS} value={booking.status} />
        </Info>
        <Info label="Hoàn tiền">
          <StatusBadge statuses={REFUND_STATUS} value={booking.refundStatus} />
        </Info>
        <Info label="Giờ chiếu">{formatDateTime(showtime.startsAt)}</Info>
        <Info label="Rạp">
          {showtime.cinemaName} · {showtime.roomName} · {showtime.format}
        </Info>
        <Info label="Đặt lúc">{formatDateTime(booking.createdAt)}</Info>
        {booking.status === 'pending_payment' && (
          <Info label="Hạn thanh toán">{formatDateTime(booking.paymentExpiresAt)}</Info>
        )}
        {contact && <Info label="Họ tên">{contact.fullName}</Info>}
        <Info label="Email">{contact?.email ?? booking.maskedEmail}</Info>
        {contact?.phone && <Info label="Số điện thoại">{contact.phone}</Info>}
      </dl>

      <section>
        <h3 className="font-semibold">Ghế và combo</h3>
        <ul className="divide-y text-sm">
          {booking.seats.map((seat) => (
            <PriceRow
              key={seat.seatId}
              label={`Ghế ${seat.label} (${SEAT_TYPE[seat.seatType]})`}
              amount={seat.unitPrice}
            />
          ))}
          {booking.combos.map((combo) => (
            <PriceRow
              key={combo.comboId}
              label={`${combo.name} × ${combo.quantity}`}
              amount={combo.unitPrice * combo.quantity}
            />
          ))}
          <PriceRow label="Tiền ghế" amount={booking.seatTotal} />
          <PriceRow label="Tiền combo" amount={booking.comboTotal} />
          <PriceRow label="Tổng cộng" amount={booking.totalAmount} strong />
        </ul>
      </section>

      {booking.tickets.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Vé</h3>
          <ul className="flex flex-wrap gap-3 text-sm">
            {booking.tickets.map((ticket) => (
              <li key={ticket.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                Vé ghế {ticket.seatLabel}
                <StatusBadge statuses={TICKET_STATUS} value={ticket.status} />
              </li>
            ))}
          </ul>
          {booking.status === 'confirmed' && (
            <p className="text-sm text-muted-foreground">Mã QR soát vé được gửi qua email đặt vé.</p>
          )}
        </section>
      )}

      {children}
    </article>
  );
}
