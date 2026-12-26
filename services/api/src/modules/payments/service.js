import { randomUUID } from 'node:crypto';
import { AppError } from '../../utils/errors.js';
import { createTicketToken, lockBooking, queueJob, releaseSeats, sha256 } from '../bookings/model.js';
import { readClock } from '../showtimes/filters.js';

export function createPaymentEventService(db, { ticketSecret, now, logger }) {
  const tokenFor = createTicketToken(ticketSecret);

  /** Lưu sự kiện đúng một lần; false nếu đã nhận trước đó, lỗi nếu cùng mã mà khác nội dung. */
  async function storeEvent(trx, event) {
    const inserted = await trx('payment_webhook_events')
      .insert({ event_id: event.eventId, payload: event })
      .onConflict('event_id').ignore().returning('event_id');
    if (inserted.length > 0) return true;

    // jsonb so sánh theo giá trị nên thứ tự trường không ảnh hưởng.
    const same = await trx('payment_webhook_events')
      .where({ event_id: event.eventId })
      .whereRaw('payload = ?::jsonb', [JSON.stringify(event)])
      .first('event_id');
    if (!same) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Mã sự kiện đã được dùng với nội dung khác');
    }
    return false;
  }

  const updateBooking = (trx, booking, values) => trx('bookings').where({ id: booking.id }).update(values);

  async function closePending(trx, booking, status) {
    if (booking.status !== 'pending_payment') return;
    await updateBooking(trx, booking, { status });
    await releaseSeats(trx, booking);
  }

  async function confirm(trx, booking, currentTime) {
    await updateBooking(trx, booking, { status: 'confirmed', paid_at: currentTime, confirmed_at: currentTime });
    // NULL nghĩa là ghế đã bán hẳn.
    await trx('seat_holds').where({ id: booking.hold_id }).update({ expires_at: null });
    const seatIds = await trx('booking_seats').where({ booking_id: booking.id }).pluck('seat_id');
    await trx('tickets').insert(seatIds.map((seatId) => {
      const id = randomUUID();
      return { id, booking_id: booking.id, seat_id: seatId, qr_token_hash: sha256(tokenFor(id)) };
    }));
    await queueJob(trx, booking.id, 'ticket_email');
  }

  async function handleSucceeded(trx, booking) {
    // Đã ghi nhận tiền (đơn confirmed hoặc đang/đã hoàn) thì không làm lại.
    if (booking.paid_at) return;
    await trx('seat_holds').where({ id: booking.hold_id }).forUpdate().first('id');
    const claims = await trx('seat_hold_seats').where({ hold_id: booking.hold_id })
      .orderBy('seat_id').forUpdate().select('is_active');
    // Đọc giờ sau khi có mọi khóa: thời gian chờ khóa cũng tính vào hạn thanh toán.
    const currentTime = await readClock(trx, now);
    if (booking.status === 'pending_payment' && currentTime < new Date(booking.payment_expires_at)
      && claims.every((claim) => claim.is_active)) {
      await confirm(trx, booking, currentTime);
      return;
    }
    await closePending(trx, booking, 'expired');
    await updateBooking(trx, booking, { paid_at: currentTime, refund_status: 'pending' });
    await queueJob(trx, booking.id, 'refund');
  }

  return {
    /** Lưu sự kiện và đổi trạng thái đơn trong cùng một transaction. */
    record(event) {
      return db.transaction(async (trx) => {
        if (!await storeEvent(trx, event)) return;
        const booking = await lockBooking(trx, { id: event.bookingId });
        if (!booking) return;
        if ((booking.payment_id ?? event.paymentId) !== event.paymentId || booking.total_amount !== event.amount) {
          logger?.warn({ eventId: event.eventId }, 'Sự kiện thanh toán không khớp với đơn, đã bỏ qua');
          return;
        }
        // Core lỡ lưu phiên vì timeout. Sự kiện đã xác minh chữ ký và Payment chỉ có một phiên mỗi đơn.
        if (!booking.payment_id) await updateBooking(trx, booking, { payment_id: event.paymentId });

        if (event.type === 'payment.succeeded') await handleSucceeded(trx, booking);
        else await closePending(trx, booking, event.type === 'payment.failed' ? 'payment_failed' : 'expired');
      });
    },
  };
}
