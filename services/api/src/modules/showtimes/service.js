import { randomUUID } from 'node:crypto';
import { apiError, inUse, invalidInput, notFound } from '../catalog/errors.js';
import { idParams } from './schemas.js';
import { assertTransition, calculateEndsAt, scheduledStatus, TURNAROUND_MINUTES } from './rules.js';

function joined(trx) {
  return trx('showtimes AS s').join('rooms AS r', 'r.id', 's.room_id')
    .join('cinemas AS c', 'c.id', 'r.cinema_id').join('movies AS m', 'm.id', 's.movie_id');
}

function selectShowtime(query) {
  return query.select('s.*', 'r.cinema_id', {
    room_name: 'r.name', cinema_name: 'c.name', city: 'c.city', address: 'c.address', movie_title: 'm.title',
    room_active: 'r.is_active', cinema_active: 'c.is_active', movie_active: 'm.is_active',
  });
}

function toDto(row) {
  return {
    id: row.id, movieId: row.movie_id, roomId: row.room_id, cinemaId: row.cinema_id, format: row.format,
    startsAt: new Date(row.starts_at).toISOString(), endsAt: new Date(row.ends_at).toISOString(), status: row.status,
    movie: { id: row.movie_id, title: row.movie_title,
      durationMinutes: (new Date(row.ends_at) - new Date(row.starts_at)) / 60000 },
    cinema: { id: row.cinema_id, name: row.cinema_name, city: row.city, address: row.address },
    room: { id: row.room_id, name: row.room_name },
  };
}

async function seatPrices(trx, id) {
  const rows = await trx('showtime_prices').where({ showtime_id: id }).orderBy('seat_type');
  return rows.map((row) => ({ seatType: row.seat_type, amount: row.amount }));
}

async function detail(trx, row) {
  return { ...toDto(row), seatPrices: await seatPrices(trx, row.id) };
}

async function record(trx, id, auth, lock = false) {
  const query = joined(trx).where('s.id', id);
  if (auth?.role === 'manager') query.where('r.cinema_id', auth.cinemaId);
  if (lock) query.forUpdate('s');
  const row = await selectShowtime(query).first();
  if (!row) throw notFound();
  return row;
}

function requirePublic(row) {
  if (row.status === 'draft' || !row.room_active || !row.cinema_active || !row.movie_active) throw notFound();
}

// clock_timestamp(), khác transaction_timestamp()/now(), được lấy sau khi chờ khóa.
async function readClock(trx, now) {
  const value = now ? await now() : (await trx.raw('SELECT clock_timestamp() AS now')).rows[0].now;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Đồng hồ server không hợp lệ');
  return date;
}

function unavailable() {
  return apiError(409, 'SHOWTIME_NOT_BOOKABLE', 'Suất chiếu không còn nhận đặt vé');
}

function missingPrice() {
  return apiError(409, 'PRICE_RULE_MISSING', 'Thiếu đơn giá cho loại ghế của phòng');
}

// TV3 giữ transaction này đến khi ghi hold/đơn xong; không khóa phòng sau khi đã khóa suất.
// now là callback tùy chọn để test, được gọi sau khi lấy khóa; production dùng giờ PostgreSQL.
export async function getBookableShowtime({ showtimeId, trx, now }) {
  const parsed = idParams.safeParse({ id: showtimeId });
  if (!parsed.success || typeof trx !== 'function' || !trx.isTransaction
    || (now !== undefined && typeof now !== 'function')) throw invalidInput();
  const row = await selectShowtime(joined(trx).where('s.id', parsed.data.id)).forShare('s').first();
  if (!row) throw notFound();
  if (!row.room_active || !row.cinema_active || !row.movie_active) throw unavailable();
  const currentTime = await readClock(trx, now);
  if (row.status !== 'on_sale' || new Date(row.starts_at) <= currentTime) throw unavailable();
  const prices = await seatPrices(trx, row.id);
  const types = await trx('seats').where({ room_id: row.room_id }).distinct('seat_type');
  if (!types.length || types.some((row) => !prices.some((price) => price.seatType === row.seat_type))) {
    throw missingPrice();
  }
  return { ...toDto(row), seatPrices: prices };
}

export function createShowtimeService(db, { now } = {}) {
  async function write(operation) {
    try {
      return await db.transaction(operation);
    } catch (err) {
      if (['23503', '23505', '40P01'].includes(err.code)) throw inUse();
      throw err;
    }
  }

  async function lockRooms(trx, ids, auth) {
    const unique = [...new Set(ids)].sort();
    const query = trx('rooms').whereIn('id', unique).orderBy('id').forUpdate();
    if (auth.role === 'manager') query.where({ cinema_id: auth.cinemaId });
    const rows = await query;
    if (rows.length !== unique.length) throw notFound();
    return rows;
  }

  async function lockExisting(trx, id, auth, newRoomId) {
    const initial = await record(trx, id, auth);
    const rooms = await lockRooms(trx, [initial.room_id, newRoomId ?? initial.room_id], auth);
    const current = await record(trx, id, auth, true);
    // Một request khác có thể chuyển phòng trong lúc request này đợi khóa phòng cũ.
    // Không lấy thêm khóa trái thứ tự; trả conflict để caller đọc lại và thử lại.
    if (current.room_id !== initial.room_id) throw inUse();
    return { row: current, rooms };
  }

  async function lockResources(trx, room, movieId, format) {
    const cinema = await trx('cinemas').where({ id: room.cinema_id }).forShare().first();
    const movie = await trx('movies').where({ id: movieId }).forShare().first();
    if (!cinema || !movie) throw notFound();
    if (!room.is_active || !cinema.is_active || !movie.is_active) throw inUse();
    if (!await trx('room_formats').where({ room_id: room.id, format }).first()) throw invalidInput();
    return movie;
  }

  async function checkOverlap(trx, input, endsAt, excludeId) {
    const query = trx('showtimes').where({ room_id: input.roomId })
      .whereRaw("starts_at < ?::timestamptz + (? * interval '1 minute')", [endsAt.toISOString(), TURNAROUND_MINUTES])
      .whereRaw("ends_at + (? * interval '1 minute') > ?::timestamptz", [TURNAROUND_MINUTES, input.startsAt]);
    if (excludeId) query.whereNot({ id: excludeId });
    if (await query.first('id')) throw apiError(409, 'SHOWTIME_OVERLAP', 'Phòng đã có lịch chiếu trong khoảng giờ này');
  }

  async function publicationPrices(trx, row) {
    const types = await trx('seats').where({ room_id: row.room_id }).distinct('seat_type');
    if (!types.length) throw apiError(409, 'SEAT_MAP_EMPTY', 'Phòng chưa có ghế để mở bán');
    const rules = await trx('price_rules').where({ cinema_id: row.cinema_id, format: row.format, is_active: true })
      .whereIn('seat_type', types.map((row) => row.seat_type)).orderBy('id').forShare();
    if (rules.length !== types.length) throw missingPrice();
    return rules;
  }

  return {
    async listShowtimes(input, auth) {
      const query = joined(db);
      if (auth.role === 'manager') {
        if (input.cinemaId && input.cinemaId !== auth.cinemaId.toLowerCase()) throw notFound();
        query.where('r.cinema_id', auth.cinemaId);
        if (input.roomId && !await db('rooms').where({ id: input.roomId, cinema_id: auth.cinemaId }).first('id')) {
          throw notFound();
        }
      } else if (input.cinemaId) query.where('r.cinema_id', input.cinemaId);
      if (input.roomId) query.where('s.room_id', input.roomId);
      if (input.status) query.where('s.status', input.status);
      const [{ total }] = await query.clone().count('* AS total');
      const direction = input.sort.split(':')[1];
      const rows = await selectShowtime(query).orderBy('s.starts_at', direction).orderBy('s.id')
        .limit(input.pageSize).offset((input.page - 1) * input.pageSize);
      return {
        data: rows.map(toDto),
        pagination: { page: input.page, pageSize: input.pageSize, total: Number(total),
          totalPages: Math.ceil(Number(total) / input.pageSize) },
      };
    },
    async getShowtime(id, auth) {
      const row = await record(db, id, auth);
      if (!auth) requirePublic(row);
      return detail(db, row);
    },
    async getSeatMap(id) {
      const row = await record(db, id);
      requirePublic(row);
      const seats = await db('seats').where({ room_id: row.room_id }).orderBy('row_index').orderBy('column_index');
      return { roomId: row.room_id, seats: seats.map((seat) => ({
        id: seat.id, roomId: seat.room_id, label: seat.label, rowIndex: seat.row_index,
        columnIndex: seat.column_index, seatType: seat.seat_type, capacity: seat.seat_type === 'double' ? 2 : 1,
      })) };
    },
    createShowtime(input, auth) {
      return write(async (trx) => {
        const [room] = await lockRooms(trx, [input.roomId], auth);
        const movie = await lockResources(trx, room, input.movieId, input.format);
        const endsAt = calculateEndsAt(input.startsAt, movie.duration_minutes);
        await checkOverlap(trx, input, endsAt);
        const id = randomUUID();
        await trx('showtimes').insert({
          id, movie_id: input.movieId, room_id: input.roomId, format: input.format,
          starts_at: input.startsAt, ends_at: endsAt, status: 'draft',
        });
        return detail(trx, await record(trx, id, auth));
      });
    },
    updateShowtime(id, input, auth) {
      return write(async (trx) => {
        const { row, rooms } = await lockExisting(trx, id, auth, input.roomId);
        if (row.status !== 'draft') throw inUse();
        const merged = {
          movieId: row.movie_id, roomId: row.room_id, format: row.format,
          startsAt: new Date(row.starts_at).toISOString(), ...input,
        };
        const room = rooms.find((room) => room.id === merged.roomId);
        const movie = await lockResources(trx, room, merged.movieId, merged.format);
        const endsAt = calculateEndsAt(merged.startsAt, movie.duration_minutes);
        await checkOverlap(trx, merged, endsAt, id);
        await trx('showtimes').where({ id }).update({
          movie_id: merged.movieId, room_id: merged.roomId, format: merged.format,
          starts_at: merged.startsAt, ends_at: endsAt, updated_at: trx.fn.now(),
        });
        return detail(trx, await record(trx, id, auth));
      });
    },
    deleteShowtime(id, auth) {
      return write(async (trx) => {
        const { row } = await lockExisting(trx, id, auth);
        if (row.status !== 'draft') throw inUse();
        await trx('showtime_prices').where({ showtime_id: id }).del();
        await trx('showtimes').where({ id }).del();
      });
    },
    changeStatus(id, target, auth) {
      return write(async (trx) => {
        const { row, rooms } = await lockExisting(trx, id, auth);
        if (row.status === target) return detail(trx, row);
        let rules;
        if (row.status === 'draft' && target === 'on_sale') {
          await lockResources(trx, rooms[0], row.movie_id, row.format);
          await checkOverlap(trx, { roomId: row.room_id, startsAt: new Date(row.starts_at).toISOString() }, new Date(row.ends_at), id);
          rules = await publicationPrices(trx, row);
        }
        assertTransition(row, target, await readClock(trx, now));
        if (rules) await trx('showtime_prices').insert(rules.map((rule) => ({
          showtime_id: id, seat_type: rule.seat_type, amount: rule.amount,
        })));
        await trx('showtimes').where({ id }).update({ status: target, updated_at: trx.fn.now() });
        return detail(trx, await record(trx, id, auth));
      });
    },
    advanceDueShowtimes() {
      return write(async (trx) => {
        const cutoff = now ? await readClock(trx, now) : trx.raw('clock_timestamp()');
        const rows = await trx('showtimes').whereIn('status', ['on_sale', 'started'])
          .where((query) => query.where((q) => q.where('status', 'on_sale').where('starts_at', '<=', cutoff))
            .orWhere((q) => q.where('status', 'started').where('ends_at', '<=', cutoff)))
          .orderBy('id').forUpdate().skipLocked();
        const currentTime = await readClock(trx, now);
        let changed = 0;
        for (const row of rows) {
          const target = scheduledStatus(row, currentTime);
          if (target === row.status) continue;
          await trx('showtimes').where({ id: row.id }).update({ status: target, updated_at: trx.fn.now() });
          changed++;
        }
        return changed;
      });
    },
  };
}
