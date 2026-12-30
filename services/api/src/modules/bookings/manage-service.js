import { AppError } from '../../utils/errors.js';
import { notFound } from '../catalog/errors.js';
import { readClock } from '../showtimes/filters.js';
import * as model from './model.js';

const CHECK_IN_BEFORE_MS = 60 * 60_000;
const MAX_CHECK_IN_SHOWTIMES = 100;

const iso = (value) => new Date(value).toISOString();
const ticketNotValid = () => new AppError(409, 'TICKET_NOT_VALID', 'Vé không có hiệu lực để soát lúc này');

// Bản SQL của effectiveStatus trong model.js.
function whereEffectiveStatus(query, status, currentTime) {
  if (status === 'pending_payment') {
    query.where('b.status', status).where('b.payment_expires_at', '>', currentTime);
  } else if (status === 'expired') {
    query.where((either) => either.where('b.status', status)
      .orWhere((due) => due.where('b.status', 'pending_payment').where('b.payment_expires_at', '<=', currentTime)));
  } else {
    query.where('b.status', status);
  }
}

// selectRows thêm cột và thứ tự cho trang; query gốc chỉ có join và điều kiện lọc.
async function paginate(query, { page, pageSize }, selectRows) {
  const [{ total }] = await query.clone().count('* AS total');
  const rows = await selectRows(query).limit(pageSize).offset((page - 1) * pageSize);
  return {
    rows,
    pagination: { page, pageSize, total: Number(total), totalPages: Math.ceil(Number(total) / pageSize) },
  };
}

export function createBookingManageService(db, { now } = {}) {
  async function listBookings(query, input, toExtra = () => ({})) {
    const currentTime = await readClock(db, now);
    if (input.status) whereEffectiveStatus(query, input.status, currentTime);
    const order = input.sort.split(':')[1];
    const { rows, pagination } = await paginate(query, input, (page) => page.select('b.*', model.showtimeColumns)
      .orderBy([{ column: 'b.created_at', order }, { column: 'b.id', order }]));

    const labels = new Map(rows.map((row) => [row.id, []]));
    const seats = await db('booking_seats AS bs').join('seats AS st', 'st.id', 'bs.seat_id')
      .whereIn('bs.booking_id', [...labels.keys()])
      .orderBy(['st.row_index', 'st.column_index']).select('bs.booking_id', 'bs.label');
    for (const seat of seats) labels.get(seat.booking_id).push(seat.label);
    return {
      data: rows.map((row) => ({
        id: row.id, bookingCode: row.booking_code, status: model.effectiveStatus(row, currentTime),
        refundStatus: row.refund_status, createdAt: iso(row.created_at),
        showtime: model.toShowtimeDto(row), totalAmount: row.total_amount, seatLabels: labels.get(row.id),
        ...toExtra(row),
      })),
      pagination,
    };
  }

  function cancel(where) {
    return db.transaction(async (trx) => {
      const locked = await model.lockBooking(trx, where);
      if (!locked) throw notFound();
      const toDto = (booking) => ({
        bookingCode: booking.booking_code, status: booking.status, refundStatus: booking.refund_status,
      });
      if (locked.status === 'cancelled') return toDto(locked);

      const { row, tickets } = await model.loadBooking(trx, { 'b.id': locked.id });
      const currentTime = await readClock(trx, now);
      if (!model.canCancel(row, { startsAt: row.starts_at, tickets, now: currentTime })) {
        throw new AppError(409, 'CANCELLATION_NOT_ALLOWED', 'Đơn không còn được phép hủy');
      }
      const [cancelled] = await trx('bookings').where({ id: row.id }).update({
        status: 'cancelled', cancelled_at: currentTime, ...(row.paid_at ? { refund_status: 'pending' } : {}),
      }).returning('*');
      await trx('tickets').where({ booking_id: row.id, status: 'issued' }).update({ status: 'void' });
      await model.releaseSeats(trx, row);
      if (row.paid_at) await model.queueJob(trx, row.id, 'refund');
      return toDto(cancelled);
    });
  }

  // cinemaId null là admin: không giới hạn rạp.
  async function requireShowtime(showtimeId, cinemaId) {
    const query = db('showtimes AS s').join('rooms AS r', 'r.id', 's.room_id').where('s.id', showtimeId);
    if (cinemaId) query.where('r.cinema_id', cinemaId);
    const showtime = await query.first('s.starts_at', 's.ends_at');
    if (!showtime) throw notFound();
    return showtime;
  }

  return {
    async lookup({ bookingCode, email }) {
      const booking = await model.loadBooking(db, { 'b.booking_code': bookingCode, 'b.contact_email': email });
      if (!booking) throw notFound();
      const dto = model.toLookupDto(booking, await readClock(db, now));
      // Đơn của tài khoản chỉ hủy được ở /me/bookings, không hủy bằng mã và email.
      return { ...dto, canCancel: dto.canCancel && !booking.row.user_id };
    },

    cancelAsGuest({ bookingCode, email }) {
      return cancel({ booking_code: bookingCode, contact_email: email, user_id: null });
    },

    cancelAsOwner(id, userId) {
      return cancel({ id, user_id: userId });
    },

    async getMyBooking(id, userId) {
      const booking = await model.loadBooking(db, { 'b.id': id, 'b.user_id': userId });
      if (!booking) throw notFound();
      return model.toDetailDto(booking, await readClock(db, now));
    },

    listMyBookings(input, userId) {
      return listBookings(model.joinShowtime(db('bookings AS b')).where('b.user_id', userId), input);
    },

    async listAdminBookings(input, cinemaId) {
      if (cinemaId && input.cinemaId && input.cinemaId !== cinemaId.toLowerCase()) throw notFound();
      const query = model.joinShowtime(db('bookings AS b'));
      const scope = cinemaId ?? input.cinemaId;
      if (scope) query.where('c.id', scope);
      if (input.showtimeId) query.where('b.showtime_id', input.showtimeId);
      return listBookings(query, input, (row) => ({
        contact: { fullName: row.contact_name, email: row.contact_email },
      }));
    },

    async listCheckInShowtimes(cinemaId) {
      const currentTime = await readClock(db, now);
      const query = db('showtimes AS s').join('rooms AS r', 'r.id', 's.room_id')
        .join('cinemas AS c', 'c.id', 'r.cinema_id').join('movies AS m', 'm.id', 's.movie_id')
        .whereNot('s.status', 'draft')
        .where('s.starts_at', '<=', new Date(currentTime.getTime() + CHECK_IN_BEFORE_MS))
        .where('s.ends_at', '>', currentTime);
      if (cinemaId) query.where('c.id', cinemaId);
      const rows = await query.select({ showtime_id: 's.id', ...model.showtimeColumns })
        .orderBy(['s.starts_at', 's.id']).limit(MAX_CHECK_IN_SHOWTIMES);
      return rows.map(model.toShowtimeDto);
    },

    async listAttendees(showtimeId, input, cinemaId) {
      await requireShowtime(showtimeId, cinemaId);
      const query = db('tickets AS t').join('bookings AS b', 'b.id', 't.booking_id')
        .join('booking_seats AS bs', { 'bs.booking_id': 't.booking_id', 'bs.seat_id': 't.seat_id' })
        .join('seats AS st', 'st.id', 't.seat_id')
        .where('b.showtime_id', showtimeId).whereNot('t.status', 'void');
      if (input.status) query.where('t.status', input.status);
      const { rows, pagination } = await paginate(query, input, (page) => page
        .select('t.id', 't.status', 't.checked_in_at', 'bs.label', 'b.contact_name')
        .orderBy(['st.row_index', 'st.column_index', 't.id']));
      return {
        data: rows.map((row) => ({
          ticketId: row.id, seatLabel: row.label, guestName: row.contact_name, status: row.status,
          checkedInAt: row.checked_in_at && iso(row.checked_in_at),
        })),
        pagination,
      };
    },

    async checkIn({ showtimeId, qrToken, cinemaId, userId }) {
      const showtime = await requireShowtime(showtimeId, cinemaId);
      return db.transaction(async (trx) => {
        const found = await trx('tickets AS t').join('bookings AS b', 'b.id', 't.booking_id')
          .where({ 't.qr_token_hash': model.sha256(qrToken), 'b.showtime_id': showtimeId })
          .first('t.id', 't.booking_id');
        if (!found) throw notFound();
        const booking = await model.lockBooking(trx, { id: found.booking_id });
        // Đọc vé và giờ sau khi có khóa: đơn có thể vừa bị hủy hoặc vé vừa được soát.
        const ticket = await trx('tickets AS t')
          .join('booking_seats AS bs', { 'bs.booking_id': 't.booking_id', 'bs.seat_id': 't.seat_id' })
          .where('t.id', found.id).first('t.id', 't.status', 'bs.label');
        const currentTime = await readClock(trx, now);
        if (ticket.status === 'checked_in') {
          throw new AppError(409, 'TICKET_ALREADY_CHECKED_IN', 'Vé đã được soát');
        }
        const opensAt = new Date(showtime.starts_at).getTime() - CHECK_IN_BEFORE_MS;
        if (ticket.status !== 'issued' || booking.status !== 'confirmed'
          || currentTime.getTime() < opensAt || currentTime >= new Date(showtime.ends_at)) throw ticketNotValid();
        await trx('tickets').where({ id: ticket.id })
          .update({ status: 'checked_in', checked_in_at: currentTime, checked_in_by: userId });
        return {
          ticketId: ticket.id, seatLabel: ticket.label, status: 'checked_in', checkedInAt: currentTime.toISOString(),
        };
      });
    },
  };
}
