import { randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../../utils/errors.js';
import { invalidInput, notFound } from '../catalog/errors.js';
import { calculateSeatSubtotal } from '../catalog/pricing.js';
import { getActiveCombos } from '../catalog/service.js';
import { readClock } from '../showtimes/filters.js';
import { getBookableShowtime } from '../showtimes/service.js';
import { effectiveStatus, loadBooking, lockBooking, sha256, toDetailDto } from './model.js';

const codeAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const maxAmount = 2147483647;

// 256 chia hết cho 32 nên lấy 5 bit cuối không làm lệch xác suất.
const randomCode = () => Array.from(randomBytes(10), (byte) => codeAlphabet[byte & 31]).join('');
const invalidHold = (message) => new AppError(409, 'INVALID_HOLD_STATE', message);
const windowClosed = () => new AppError(409, 'PAYMENT_WINDOW_CLOSED', 'Đơn không còn chờ thanh toán');

function hashRequest({ holdId, combos, contact }) {
  return sha256(JSON.stringify([
    holdId,
    combos.map(({ comboId, quantity }) => [comboId, quantity]).sort(([a], [b]) => (a < b ? -1 : 1)),
    contact.fullName, contact.email, contact.phone ?? null,
  ]));
}

export function createBookingService(db, { paymentClient, now, newCode = randomCode }) {
  async function detail(trx, bookingId) {
    return toDetailDto(await loadBooking(trx, { 'b.id': bookingId }), await readClock(trx, now));
  }

  /** Trả đơn đã có nếu đây là lần gửi lại; undefined nếu lượt giữ còn dùng được. */
  async function checkHold(trx, hold, { userId, idempotencyKey, requestHash }) {
    if (!hold || (hold.user_id && hold.user_id !== userId)) throw notFound();
    if (hold.status === 'released') throw invalidHold('Lượt giữ ghế đã được nhả');
    if (hold.status === 'active') {
      if (new Date(hold.expires_at) <= await readClock(trx, now)) {
        throw new AppError(409, 'HOLD_EXPIRED', 'Lượt giữ ghế đã hết hạn');
      }
      return undefined;
    }

    const booking = await trx('bookings').where({ hold_id: hold.id }).first();
    if (booking.user_id && booking.user_id !== userId) throw notFound();
    if (booking.idempotency_key !== idempotencyKey) throw invalidHold('Lượt giữ ghế đã chuyển thành đơn');
    if (booking.request_hash !== requestHash) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã dùng cho yêu cầu khác');
    }
    return detail(trx, booking.id);
  }

  async function insertBooking(trx, booking) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const inserted = await trx('bookings').insert({ ...booking, booking_code: newCode() })
        .onConflict('booking_code').ignore().returning('id');
      if (inserted.length) return;
    }
    throw new Error('Không tạo được mã đặt chỗ duy nhất');
  }

  async function findOwned(bookingId, { userId, holdToken }) {
    const booking = await db('bookings AS b').join('seat_holds AS h', 'h.id', 'b.hold_id')
      .where({ 'b.id': bookingId }).first('b.*', 'h.token_hash');
    const isOwner = booking && (booking.user_id
      ? booking.user_id === userId
      : holdToken && booking.token_hash === sha256(holdToken));
    if (!isOwner) throw notFound();
    return booking;
  }

  const toSession = (booking) => ({
    paymentId: booking.payment_id, checkoutUrl: booking.checkout_url,
    expiresAt: new Date(booking.payment_expires_at).toISOString(),
  });

  return {
    createBooking({ body, holdToken, idempotencyKey, userId = null }) {
      const request = { userId, idempotencyKey, requestHash: hashRequest(body) };
      return db.transaction(async (trx) => {
        const findHold = () => trx('seat_holds').where({ id: body.holdId, token_hash: sha256(holdToken) });
        // Đọc trước để biết suất; kiểm tra lại sau khi khóa theo thứ tự suất → lượt giữ.
        const found = await findHold().first();
        const replay = await checkHold(trx, found, request);
        if (replay) return replay;
        if (userId && !await trx('users').where({ id: userId }).whereNull('locked_at').first('id')) {
          throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không còn hiệu lực');
        }

        const showtime = await getBookableShowtime({ showtimeId: found.showtime_id, trx, now });
        const hold = await findHold().forUpdate().first();
        const concurrent = await checkHold(trx, hold, request);
        if (concurrent) return concurrent;

        const seats = await trx('seat_hold_seats AS hs').join('seats AS s', 's.id', 'hs.seat_id')
          .where({ 'hs.hold_id': hold.id }).select('s.id', 's.label', 's.seat_type');
        const combos = await getActiveCombos({ comboIds: body.combos.map((item) => item.comboId), trx });
        const seatTotal = calculateSeatSubtotal({
          seatTypes: seats.map((seat) => seat.seat_type), seatPrices: showtime.seatPrices,
        });
        const comboTotal = combos.reduce((sum, combo, index) => sum + combo.price * body.combos[index].quantity, 0);
        if (seatTotal + comboTotal > maxAmount) throw invalidInput();

        const id = randomUUID();
        await insertBooking(trx, {
          id, hold_id: hold.id, showtime_id: hold.showtime_id, user_id: userId,
          idempotency_key: idempotencyKey, request_hash: request.requestHash,
          contact_name: body.contact.fullName, contact_email: body.contact.email,
          contact_phone: body.contact.phone ?? null,
          seat_total: seatTotal, combo_total: comboTotal, total_amount: seatTotal + comboTotal,
          payment_expires_at: hold.expires_at, created_at: await readClock(trx, now),
        });
        const prices = new Map(showtime.seatPrices.map((price) => [price.seatType, price.amount]));
        await trx('booking_seats').insert(seats.map((seat) => ({
          booking_id: id, seat_id: seat.id, label: seat.label, seat_type: seat.seat_type,
          unit_price: prices.get(seat.seat_type),
        })));
        if (combos.length) {
          await trx('booking_combos').insert(combos.map((combo, index) => ({
            booking_id: id, combo_id: combo.id, name: combo.name, unit_price: combo.price,
            quantity: body.combos[index].quantity,
          })));
        }
        await trx('seat_holds').where({ id: hold.id }).update({ status: 'converted' });
        return detail(trx, id);
      });
    },

    async createPaymentSession(bookingId, credentials) {
      const booking = await findOwned(bookingId, credentials);
      if (effectiveStatus(booking, await readClock(db, now)) !== 'pending_payment') throw windowClosed();
      if (booking.payment_id) return toSession(booking);

      let session;
      try {
        session = await paymentClient.createSession({
          bookingId, amount: booking.total_amount, expiresAt: new Date(booking.payment_expires_at).toISOString(),
        });
      } catch {
        // Client đã ghi log nguyên nhân, không kèm dữ liệu đơn.
        throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Dịch vụ thanh toán chưa sẵn sàng, vui lòng thử lại');
      }

      const { saved, open } = await db.transaction(async (trx) => {
        const current = await lockBooking(trx, { id: bookingId });
        if (!current.payment_id) {
          // Lưu cả khi đơn vừa đóng, để webhook của phiên này vẫn khớp với đơn.
          const values = { payment_id: session.paymentId, checkout_url: session.checkoutUrl };
          await trx('bookings').where({ id: bookingId }).update(values);
          Object.assign(current, values);
        }
        return { saved: current, open: effectiveStatus(current, await readClock(trx, now)) === 'pending_payment' };
      });
      if (!open) throw windowClosed();
      return toSession(saved);
    },
  };
}
