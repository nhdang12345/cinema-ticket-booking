import { createHash, createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';
import { AppError } from '../../utils/errors.js';
import { notFound } from '../catalog/errors.js';
import { readClock } from '../showtimes/filters.js';
import { createShowtimeService, getBookableShowtime } from '../showtimes/service.js';
import { leavesOrphanSeat } from './orphan.js';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const seatUnavailable = () => new AppError(409, 'SEAT_UNAVAILABLE', 'Ghế vừa được giữ hoặc đặt');

// expires_at NULL là ghế đã bán (D6). Hết hạn được xét theo giờ, không chờ job dọn.
function occupiedSeats(trx, showtimeId, currentTime) {
  return trx('seat_hold_seats AS hs').join('seat_holds AS h', 'h.id', 'hs.hold_id')
    .where({ 'hs.showtime_id': showtimeId, 'hs.is_active': true })
    .where((query) => query.whereNull('h.expires_at').orWhere('h.expires_at', '>', currentTime))
    .select('hs.seat_id', 'h.expires_at');
}

function lockKey(trx, key) {
  return trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [key]);
}

// Khóa theo thứ tự ghế để hai transaction cùng nhả một nhóm ghế không khóa chéo nhau.
export async function deactivateClaims(trx, filter) {
  const rows = await filter(trx('seat_hold_seats').where({ is_active: true }))
    .orderBy('seat_id').forUpdate().select('hold_id', 'seat_id');
  if (!rows.length) return;
  await trx('seat_hold_seats').whereIn(['hold_id', 'seat_id'], rows.map((row) => [row.hold_id, row.seat_id]))
    .update({ is_active: false });
}

export function createHoldService(db, {
  tokenSecret, holdMinutes = 10, maxActivePerUser = 3, maxActivePerIp = 5, now,
}) {
  // Khóa con riêng cho module, không dùng thẳng khóa ký JWT.
  const key = Buffer.from(hkdfSync('sha256', tokenSecret, '', 'cinema-seat-hold', 32));
  const keyedHash = (label, value) => createHmac('sha256', key).update(`${label}:${value}`);
  // Tính lại được token từ ID nên gửi lại Idempotency-Key vẫn trả đúng token mà CSDL chỉ lưu hash.
  const tokenFor = (holdId) => keyedHash('token', holdId).digest('base64url');

  const toDto = (hold, seatIds) => ({
    holdId: hold.id, holdToken: tokenFor(hold.id), showtimeId: hold.showtime_id, seatIds,
    expiresAt: new Date(hold.initial_expires_at).toISOString(),
  });

  async function findReplay(trx, { showtimeId, seatIds, idempotencyKey, userId }) {
    const hold = await trx('seat_holds').where({ user_id: userId, idempotency_key: idempotencyKey }).first();
    if (!hold) return undefined;
    const saved = await trx('seat_hold_seats').where({ hold_id: hold.id }).orderBy('seat_id').pluck('seat_id');
    if (hold.showtime_id !== showtimeId || saved.join() !== seatIds.join()) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key đã dùng cho yêu cầu khác');
    }
    return toDto(hold, saved);
  }

  async function checkQuota(trx, userId, ipHash) {
    const query = trx('seat_holds').where({ status: 'active' }).where('expires_at', '>', await readClock(trx, now));
    if (userId) query.where({ user_id: userId });
    else query.where({ ip_hash: ipHash }).whereNull('user_id');
    const [{ total }] = await query.count('* AS total');
    if (Number(total) >= (userId ? maxActivePerUser : maxActivePerIp)) {
      throw new AppError(429, 'RATE_LIMITED', 'Bạn đang giữ quá nhiều lượt ghế, hãy nhả bớt hoặc chờ hết hạn');
    }
  }

  async function lockAffectedRows(trx, roomId, seatIds) {
    const selected = await trx('seats').where({ room_id: roomId }).whereIn('id', seatIds).select('row_index');
    if (selected.length !== seatIds.length) throw notFound();
    // Khóa cả hàng ghế: hai người chọn ghế cạnh nhau cùng lúc cũng không thể để lại ghế lẻ.
    return trx('seats').where({ room_id: roomId })
      .whereIn('row_index', [...new Set(selected.map((seat) => seat.row_index))])
      .orderBy('id').forNoKeyUpdate();
  }

  return {
    async getAvailability(showtimeId) {
      const { seats } = await createShowtimeService(db).getSeatMap(showtimeId);
      const asOf = await readClock(db, now);
      const occupied = new Map((await occupiedSeats(db, showtimeId, asOf))
        .map((row) => [row.seat_id, row.expires_at ? 'held' : 'booked']));
      return {
        showtimeId, asOf: asOf.toISOString(),
        seats: seats.map(({ id }) => ({ seatId: id, status: occupied.get(id) ?? 'available' })),
      };
    },

    createHold({ showtimeId, seatIds: requested, idempotencyKey, userId = null, ip }) {
      const seatIds = [...requested].sort();
      const ipHash = keyedHash('ip', ipKeyGenerator(ip)).digest('hex');
      return db.transaction(async (trx) => {
        // Thứ tự khóa cố định: idempotency → chủ thể → suất → ghế.
        await lockKey(trx, `hold-key:${userId ?? 'guest'}:${idempotencyKey}`);
        const replay = await findReplay(trx, { showtimeId, seatIds, idempotencyKey, userId });
        if (replay) return replay;
        await lockKey(trx, `hold-owner:${userId ?? ipHash}`);
        if (userId && !await trx('users').where({ id: userId }).whereNull('locked_at').first('id')) {
          throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không còn hiệu lực');
        }

        const showtime = await getBookableShowtime({ showtimeId, trx, now });
        await checkQuota(trx, userId, ipHash);
        const seats = await lockAffectedRows(trx, showtime.roomId, seatIds);
        // Đọc lại giờ sau khi chờ khóa.
        const currentTime = await readClock(trx, now);
        if (new Date(showtime.startsAt) <= currentTime) {
          throw new AppError(409, 'SHOWTIME_NOT_BOOKABLE', 'Suất chiếu không còn nhận đặt vé');
        }

        const occupied = new Set((await occupiedSeats(trx, showtimeId, currentTime)).map((row) => row.seat_id));
        if (seatIds.some((id) => occupied.has(id))) throw seatUnavailable();
        if (leavesOrphanSeat(seats.map((seat) => ({
          id: seat.id, rowIndex: seat.row_index, columnIndex: seat.column_index,
          seatType: seat.seat_type, available: !occupied.has(seat.id),
        })), seatIds)) {
          throw new AppError(422, 'ORPHAN_SEAT', 'Lựa chọn để lại một ghế trống lẻ, vui lòng chọn lại');
        }

        // Ghế đang trống mà vẫn còn lượt chiếm thì lượt đó đã hết hạn.
        await deactivateClaims(trx, (query) => query.where({ showtime_id: showtimeId }).whereIn('seat_id', seatIds));
        const id = randomUUID();
        const expiresAt = new Date(currentTime.getTime() + holdMinutes * 60_000);
        const [hold] = await trx('seat_holds').insert({
          id, showtime_id: showtimeId, user_id: userId, token_hash: sha256(tokenFor(id)), ip_hash: ipHash,
          idempotency_key: idempotencyKey, expires_at: expiresAt, initial_expires_at: expiresAt,
        }).returning('*');
        await trx('seat_hold_seats').insert(seatIds.map((seatId) => ({
          hold_id: id, showtime_id: showtimeId, seat_id: seatId,
        })));
        return toDto(hold, seatIds);
      }).catch((err) => {
        if (err.code === '23505' && err.constraint === 'seat_hold_seats_claim_idx') throw seatUnavailable();
        throw err;
      });
    },

    releaseHold({ holdId, holdToken, userId = null }) {
      return db.transaction(async (trx) => {
        const hold = await trx('seat_holds').where({ id: holdId, token_hash: sha256(holdToken) }).forUpdate().first();
        if (!hold || (hold.user_id && hold.user_id !== userId)) throw notFound();
        if (hold.status === 'converted') {
          throw new AppError(409, 'INVALID_HOLD_STATE', 'Lượt giữ ghế đã chuyển thành đơn');
        }
        if (hold.status === 'released') return;
        await deactivateClaims(trx, (query) => query.where({ hold_id: holdId }));
        await trx('seat_holds').where({ id: holdId }).update({ status: 'released' });
      });
    },
  };
}
