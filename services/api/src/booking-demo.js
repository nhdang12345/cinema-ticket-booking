import { demoCinemaReplacements, films, provinces } from './booking-demo-data.js';
import { buildDemoCatalog } from './demo-catalog.js';
import { TURNAROUND_MINUTES } from './modules/showtimes/rules.js';

const minuteMs = 60_000;
const dayMs = 1_440 * minuteMs;
const vietnamOffset = 420 * minuteMs;
const turnaround = TURNAROUND_MINUTES * minuteMs;
const slots = [660, 900, 1140];
const formats = ['2D', '3D', 'IMAX'];
const seatTypes = ['standard', 'vip', 'double'];
const columnIndices = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11];
const comboImage = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/11/Microwave_popcorn-.jpg/330px-Microwave_popcorn-.jpg';
const tables = ['cinemas', 'genres', 'movies', 'combos', 'rooms', 'movie_genres', 'price_rules', 'room_formats', 'seats', 'showtimes', 'showtime_prices'];

function demoId(prefix, value) {
  return `${prefix}000000-0000-4000-8000-${value.toString(16).padStart(12, '0')}`;
}

function demoNumber(id) {
  return Number.parseInt(id.slice(-12), 16);
}

async function insertRows(trx, table, rows, conflict = 'id', returning) {
  const inserted = [];
  for (let index = 0; index < rows.length; index += 500) {
    const batch = trx(table).insert(rows.slice(index, index + 500)).onConflict(conflict).ignore();
    if (returning) {
      inserted.push(...await batch.returning(returning));
    }
    else {
      await batch;
    }
  }
  return inserted;
}

function buildCatalog() {
  const cinemas = provinces.flatMap(([code, city]) => ['Trung tâm', 'Quảng trường'].map((label, index) => ({
    id: demoId('91', code * 2 + index),
    name: `Cinema Demo ${city} · ${label}`,
    city,
    address: `Địa chỉ minh họa tại ${city}`,
  })));
  const rooms = cinemas.flatMap((cinema) => [0, 1].map((index) => {
    const number = demoNumber(cinema.id) * 2 + index;
    return {
      id: demoId('95', number), cinema_id: cinema.id, name: `Phòng ${index + 1}`,
    };
  }));
  const movies = films.map(({ key, title, duration, releaseDate, synopsis, poster }) => ({
    id: demoId('93', key), title, synopsis, poster_url: poster,
    duration_minutes: duration, release_date: releaseDate,
  }));
  const combos = [
    ['Demo · Combo Một người', 'Một bắp rang và một nước ngọt.', 65_000],
    ['Demo · Combo Hai người', 'Một bắp rang lớn và hai nước ngọt.', 99_000],
    ['Demo · Combo Nhóm', 'Hai bắp rang và bốn nước ngọt.', 169_000],
  ].map(([name, description, price], index) => ({
    id: demoId('94', index + 1), name, description, price, image_url: comboImage,
  }));
  const roomFormats = rooms.flatMap((room, index) => [
    { room_id: room.id, format: '2D' },
    { room_id: room.id, format: index % 2 === 0 ? '3D' : 'IMAX' },
  ]);
  const seats = rooms.flatMap((room) => Array.from({ length: 6 }, (_, row) => {
    const prefix = String.fromCharCode(65 + row);
    const double = row === 5;
    return (double ? [1, 3, 7, 9] : columnIndices).map((column) => ({
      id: demoId('96', demoNumber(room.id) * 100 + row * 12 + column),
      room_id: room.id,
      label: double ? `${prefix}${column + 1}-${prefix}${column + 2}` : `${prefix}${column + 1}`,
      row_index: row, column_index: column,
      seat_type: double ? 'double' : row === 4 ? 'vip' : 'standard',
    }));
  }).flat());
  const priceRules = cinemas.flatMap((cinema) => formats.flatMap((format, formatIndex) =>
    seatTypes.map((seatType, typeIndex) => ({
      id: demoId('97', demoNumber(cinema.id) * 9 + formatIndex * 3 + typeIndex),
      cinema_id: cinema.id, format, seat_type: seatType,
      amount: [75_000, 95_000, 150_000][typeIndex] + formatIndex * (seatType === 'double' ? 40_000 : 20_000),
    })),
  ));
  return { cinemas, rooms, movies, combos, roomFormats, seats, priceRules };
}

function groupRows(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = row[key];
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(row);
  }
  return groups;
}

async function seedShowtimes(trx, catalog, firstDay) {
  const roomIds = catalog.rooms.map(({ id }) => id);
  const rooms = await trx('rooms as r').join('cinemas as c', 'c.id', 'r.cinema_id')
    .whereIn('r.id', roomIds).where('r.is_active', true).where('c.is_active', true)
    .select('r.id', 'r.cinema_id');
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const movies = await trx('movies').whereIn('id', catalog.movies.map(({ id }) => id))
    .where('is_active', true).select('id', 'duration_minutes');
  const movieById = new Map(movies.map((movie) => [movie.id, movie]));
  const availableFormats = groupRows(await trx('room_formats').whereIn('room_id', roomIds), 'room_id');
  const availableTypes = groupRows(await trx('seats').distinct('room_id', 'seat_type').whereIn('room_id', roomIds), 'room_id');
  const prices = groupRows(await trx('price_rules').where('is_active', true)
    .whereIn('cinema_id', [...new Set(rooms.map((room) => room.cinema_id))]), 'cinema_id');
  const starts = firstDay * dayMs - vietnamOffset;
  const occupied = groupRows(await trx('showtimes').whereIn('room_id', roomIds)
    .where('starts_at', '<', new Date(starts + 7 * dayMs + turnaround))
    .where('ends_at', '>', new Date(starts - turnaround))
    .select('room_id', 'starts_at', 'ends_at'), 'room_id');
  const showtimes = [];
  const snapshots = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const day = firstDay + offset;
    for (const [index, plannedRoom] of catalog.rooms.entries()) {
      const room = roomById.get(plannedRoom.id);
      const types = availableTypes.get(plannedRoom.id) ?? [];
      const supported = availableFormats.get(plannedRoom.id) ?? [];
      if (!room || !types.length || !supported.length) continue;
      const intervals = occupied.get(room.id) ?? [];
      occupied.set(room.id, intervals);
      const roomCode = demoNumber(room.id);

      for (const [slot, minute] of slots.entries()) {
        const plannedMovie = catalog.movies[(day + index * slots.length + slot) % catalog.movies.length];
        const movie = movieById.get(plannedMovie.id);
        if (!movie) continue;
        const preferredFormat = (day + slot) % 2 === 0 ? '2D' : index % 2 === 0 ? '3D' : 'IMAX';
        const format = supported.find((row) => row.format === preferredFormat)?.format ?? supported[0].format;
        const rules = (prices.get(room.cinema_id) ?? []).filter((rule) => rule.format === format);
        const priceByType = new Map(rules.map((rule) => [rule.seat_type, rule.amount]));
        if (types.some(({ seat_type }) => !priceByType.has(seat_type))) continue;

        const start = starts + (offset * 1440 + minute) * minuteMs;
        const end = start + movie.duration_minutes * minuteMs;
        if (intervals.some((row) => start < Number(row.ends_at) + turnaround && Number(row.starts_at) < end + turnaround)) continue;

        const id = demoId('98', day * 10_000 + roomCode * 10 + slot);
        const row = {
          id, movie_id: movie.id, room_id: room.id, format, status: 'on_sale',
          starts_at: new Date(start), ends_at: new Date(end),
        };
        intervals.push(row);
        showtimes.push(row);
        snapshots.push(...types.map(({ seat_type }) => ({ showtime_id: id, seat_type, amount: priceByType.get(seat_type) })));
      }
    }
  }

  const inserted = await insertRows(trx, 'showtimes', showtimes, 'id', 'id');
  const insertedIds = new Set(inserted.map(({ id }) => id));
  await insertRows(trx, 'showtime_prices', snapshots.filter((snapshot) => insertedIds.has(snapshot.showtime_id)), ['showtime_id', 'seat_type']);
  return inserted.length;
}

/** Xóa dòng không còn nơi nào dùng, dòng còn được dùng thì ẩn khỏi trang khách hàng. */
async function removeOrHide(trx, table, ids, references, removeChildren) {
  const unused = trx(table).whereIn('id', ids).select('id').forUpdate();
  for (const [child, column] of references) {
    unused.whereNotExists(trx(child).select(1).where(`${child}.${column}`, trx.ref(`${table}.id`)));
  }
  const removable = (await unused).map(({ id }) => id);
  if (removeChildren) await removeChildren(removable);
  const removed = await trx(table).whereIn('id', removable).del();
  const hidden = await trx(table).whereIn('id', ids).where({ is_active: true }).update({ is_active: false });
  return { removed, hidden };
}

async function removeLegacyCatalog(trx, reference) {
  // B2 dùng ID cố định; giới hạn thay thế chính xác các dòng thuộc bộ seed đó.
  const catalog = buildDemoCatalog(reference);
  const ids = (table) => catalog[table].map(({ id }) => id);
  for (const { legacyId, replacementId, userIds } of demoCinemaReplacements) {
    await trx('users').where({ cinema_id: legacyId }).whereIn('id', userIds)
      .update({ cinema_id: replacementId, updated_at: reference });
  }

  // Suất đã có người giữ ghế hoặc đặt vé thì giữ lại, đơn cũ vẫn xem được.
  const showtimeIds = await trx('showtimes').whereIn('id', ids('showtimes'))
    .whereNotExists(trx('seat_holds').select(1).where('seat_holds.showtime_id', trx.ref('showtimes.id'))).pluck('id');
  await trx('showtime_prices').whereIn('showtime_id', showtimeIds).del();
  const showtimes = await trx('showtimes').whereIn('id', showtimeIds).del();

  const rooms = await removeOrHide(trx, 'rooms', ids('rooms'), [['showtimes', 'room_id']], async (roomIds) => {
    await trx('room_formats').whereIn('room_id', roomIds).del();
    await trx('seats').whereIn('room_id', roomIds).del();
  });
  const cinemas = await removeOrHide(trx, 'cinemas', ids('cinemas'), [['rooms', 'cinema_id'], ['users', 'cinema_id']],
    (cinemaIds) => trx('price_rules').whereIn('cinema_id', cinemaIds).del());
  const movies = await removeOrHide(trx, 'movies', ids('movies'), [['showtimes', 'movie_id']],
    (movieIds) => trx('movie_genres').whereIn('movie_id', movieIds).del());
  await trx('genres').whereIn('id', ids('genres')).whereNotExists(
    trx('movie_genres').select('genre_id').whereColumn('genre_id', 'genres.id'),
  ).del();
  const combos = await removeOrHide(trx, 'combos', ids('combos'), [['booking_combos', 'combo_id']]);

  return {
    legacyRemoved: { movies: movies.removed, cinemas: cinemas.removed, showtimes, combos: combos.removed },
    legacyHidden: { movies: movies.hidden, cinemas: cinemas.hidden, rooms: rooms.hidden, combos: combos.hidden },
  };
}

export async function seedBookingDemo(db, now) {
  return db.transaction(async (trx) => {
    await trx.raw(`LOCK TABLE ${tables.map(() => '??').join(', ')} IN SHARE ROW EXCLUSIVE MODE`, tables);
    const reference = now ?? (await trx.raw('SELECT clock_timestamp() AS now')).rows[0].now;
    if (!(reference instanceof Date) || !Number.isFinite(reference.getTime())) {
      throw new Error('Thời điểm tạo lịch mẫu không hợp lệ');
    }
    const firstDay = Math.floor((reference.getTime() + vietnamOffset) / dayMs) + 1;
    const catalog = buildCatalog();
    const genreNames = [...new Set(films.flatMap(({ genres }) => genres))];
    await insertRows(trx, 'genres', genreNames.map((name, index) => ({ id: demoId('92', index + 1), name })), 'name');
    const genreIds = new Map((await trx('genres').whereIn('name', genreNames).select('id', 'name'))
      .map(({ id, name }) => [name, id]));

    await insertRows(trx, 'cinemas', catalog.cinemas);
    await insertRows(trx, 'movies', catalog.movies);
    await insertRows(trx, 'combos', catalog.combos);
    await insertRows(trx, 'rooms', catalog.rooms);
    await insertRows(trx, 'movie_genres', films.flatMap(({ key, genres }) => genres.map((genre) => ({
      movie_id: demoId('93', key), genre_id: genreIds.get(genre),
    }))), ['movie_id', 'genre_id']);
    await insertRows(trx, 'room_formats', catalog.roomFormats, ['room_id', 'format']);
    await insertRows(trx, 'seats', catalog.seats);
    await insertRows(trx, 'price_rules', catalog.priceRules, ['cinema_id', 'format', 'seat_type']);

    const legacy = await removeLegacyCatalog(trx, reference);
    return {
      provinces: provinces.length, movies: catalog.movies.length, cinemas: catalog.cinemas.length,
      rooms: catalog.rooms.length, seats: catalog.seats.length, combos: catalog.combos.length,
      ...legacy,
      showtimesInserted: await seedShowtimes(trx, catalog, firstDay),
      from: new Date(firstDay * dayMs).toISOString().slice(0, 10),
      through: new Date((firstDay + 6) * dayMs).toISOString().slice(0, 10),
    };
  });
}
