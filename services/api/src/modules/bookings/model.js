import { createHash, createHmac, hkdfSync } from 'node:crypto';
import { deactivateClaims } from '../holds/service.js';

export const CANCEL_BEFORE_MINUTES = 60;

export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** Token QR tính lại được từ ID vé, nên CSDL chỉ cần lưu hash. */
export function createTicketToken(secret) {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'cinema-ticket-qr', 32));
  return (ticketId) => createHmac('sha256', key).update(ticketId).digest('base64url');
}

// Đơn quá hạn thanh toán được coi là expired ngay, kể cả khi job chưa kịp cập nhật.
export function effectiveStatus(booking, now) {
  return booking.status === 'pending_payment' && new Date(booking.payment_expires_at) <= now
    ? 'expired' : booking.status;
}

export function canCancel(booking, { startsAt, tickets, now }) {
  const status = effectiveStatus(booking, now);
  if (status === 'pending_payment') return true;
  return status === 'confirmed' && tickets.every((ticket) => ticket.status !== 'checked_in')
    && new Date(startsAt).getTime() - now.getTime() >= CANCEL_BEFORE_MINUTES * 60_000;
}

export function maskEmail(email) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

/** Khóa đơn trước khi quyết định trạng thái. Thứ tự: đơn → lượt giữ → ghế. */
export function lockBooking(trx, where) {
  return trx('bookings').where(where).forUpdate().first();
}

/** Nhả ghế của đơn; gọi khi đã khóa đơn. */
export async function releaseSeats(trx, booking) {
  await trx('seat_holds').where({ id: booking.hold_id }).forUpdate().first('id');
  await deactivateClaims(trx, (query) => query.where({ hold_id: booking.hold_id }));
}

/** Ghi việc gọi service khác trong cùng transaction với thay đổi trạng thái đơn. */
export function queueJob(trx, bookingId, kind) {
  return trx('booking_jobs').insert({ booking_id: bookingId, kind }).onConflict(['booking_id', 'kind']).ignore();
}

/** Join suất chiếu cho đơn, dùng alias b, s, r, c, m. */
export function joinShowtime(query) {
  return query.join('showtimes AS s', 's.id', 'b.showtime_id').join('rooms AS r', 'r.id', 's.room_id')
    .join('cinemas AS c', 'c.id', 'r.cinema_id').join('movies AS m', 'm.id', 's.movie_id');
}

export const showtimeColumns = {
  format: 's.format', starts_at: 's.starts_at', ends_at: 's.ends_at',
  movie_title: 'm.title', cinema_id: 'c.id', cinema_name: 'c.name', room_name: 'r.name',
};

export function toShowtimeDto(row) {
  return {
    id: row.showtime_id, movieTitle: row.movie_title, cinemaName: row.cinema_name, roomName: row.room_name,
    format: row.format, startsAt: new Date(row.starts_at).toISOString(), endsAt: new Date(row.ends_at).toISOString(),
  };
}

/** Đọc đủ một đơn: { row, seats, combos, tickets }, hoặc undefined. where dùng alias b, ví dụ { 'b.id': id }. */
export async function loadBooking(trx, where) {
  const row = await joinShowtime(trx('bookings AS b')).where(where).select('b.*', showtimeColumns).first();
  if (!row) return undefined;
  const seats = await trx('booking_seats AS bs').join('seats AS st', 'st.id', 'bs.seat_id')
    .where({ 'bs.booking_id': row.id }).orderBy(['st.row_index', 'st.column_index']).select('bs.*');
  const combos = await trx('booking_combos').where({ booking_id: row.id }).orderBy(['name', 'combo_id']);
  const tickets = await trx('tickets').where({ booking_id: row.id });
  const labels = new Map(seats.map((seat, index) => [seat.seat_id, { label: seat.label, index }]));
  return {
    row, seats, combos,
    tickets: tickets.map((ticket) => ({ ...ticket, seat_label: labels.get(ticket.seat_id).label }))
      .sort((a, b) => labels.get(a.seat_id).index - labels.get(b.seat_id).index),
  };
}

function toCommonDto({ row, seats, combos, tickets }, now) {
  return {
    bookingCode: row.booking_code, status: effectiveStatus(row, now), refundStatus: row.refund_status,
    createdAt: new Date(row.created_at).toISOString(),
    paymentExpiresAt: new Date(row.payment_expires_at).toISOString(),
    showtime: toShowtimeDto(row),
    seatTotal: row.seat_total, comboTotal: row.combo_total, totalAmount: row.total_amount,
    canCancel: canCancel(row, { startsAt: row.starts_at, tickets, now }),
    seats: seats.map((seat) => ({
      seatId: seat.seat_id, label: seat.label, seatType: seat.seat_type, unitPrice: seat.unit_price,
    })),
    combos: combos.map((combo) => ({
      comboId: combo.combo_id, name: combo.name, quantity: combo.quantity, unitPrice: combo.unit_price,
    })),
    tickets: tickets.map((ticket) => ({ id: ticket.id, seatLabel: ticket.seat_label, status: ticket.status })),
  };
}

/** DTO cho chủ đơn. */
export function toDetailDto(booking, now) {
  const { row } = booking;
  return {
    id: row.id, ...toCommonDto(booking, now),
    contact: { fullName: row.contact_name, email: row.contact_email, phone: row.contact_phone },
  };
}

/** DTO tra cứu bằng mã và email. */
export function toLookupDto(booking, now) {
  return { ...toCommonDto(booking, now), maskedEmail: maskEmail(booking.row.contact_email) };
}
