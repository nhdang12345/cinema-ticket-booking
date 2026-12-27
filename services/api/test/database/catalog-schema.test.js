import { randomUUID } from 'node:crypto';
import knex from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { resetCatalog, seed } from '../../seeds/001_catalog_demo.js';
import { seed as seedDemoUsers } from '../../seeds/01_demo_users.js';
import { seedBookingDemo } from '../../src/booking-demo.js';
import { createHoldService } from '../../src/modules/holds/service.js';
import { createShowtimeService } from '../../src/modules/showtimes/service.js';

const schema = `tv2_b1_${randomUUID().replaceAll('-', '')}`;
const tables = [
  'cinemas', 'genres', 'movies', 'combos', 'rooms', 'movie_genres',
  'price_rules', 'room_formats', 'seats', 'showtimes', 'showtime_prices',
];
let adminDb;
let db;
let schemaCreated = false;

async function assertTestDatabase(connection) {
  const { rows } = await connection.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv2_b1_[a-f0-9]{32}$/.test(schema)) {
    throw new Error('Từ chối tạo/xóa schema ngoài CSDL test đã chỉ định');
  }
}

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase(adminDb);
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  schemaCreated = true;
  db = knex({
    ...config,
    searchPath: [schema],
    pool: { ...config.pool, min: 0, max: 2 },
    migrations: { ...config.migrations, schemaName: schema },
  });
  await db.migrate.latest();
});

afterAll(async () => {
  try {
    if (db) await db.destroy();
  } finally {
    if (adminDb) {
      try {
        if (schemaCreated) {
          await assertTestDatabase(adminDb);
          await adminDb.raw('DROP SCHEMA ?? CASCADE', [schema]);
        }
      } finally {
        await adminDb.destroy();
      }
    }
  }
});

// Mỗi ca dùng transaction riêng rồi rollback, kể cả khi constraint làm transaction bị abort.
async function withCatalog(assertion) {
  const trx = await db.transaction();
  try {
    const ids = Object.fromEntries([
      'cinema', 'genre', 'movie', 'combo', 'room', 'seat', 'price', 'showtime',
    ].map((name) => [name, randomUUID()]));
    await trx('cinemas').insert({ id: ids.cinema, name: 'Cinema 1', city: 'City', address: 'Address' });
    await trx('genres').insert({ id: ids.genre, name: 'Adventure' });
    await trx('movies').insert({
      id: ids.movie,
      title: 'Sample movie',
      synopsis: 'Sample synopsis',
      duration_minutes: 120,
      release_date: '2030-01-01',
      poster_url: 'https://example.com/poster.jpg',
    });
    await trx('combos').insert({
      id: ids.combo, name: 'Combo', description: 'Popcorn and drinks',
      image_url: 'https://example.com/combo.jpg', price: 65000,
    });
    await trx('rooms').insert({ id: ids.room, cinema_id: ids.cinema, name: 'Room 1' });
    await trx('room_formats').insert({ room_id: ids.room, format: '2D' });
    await trx('movie_genres').insert({ movie_id: ids.movie, genre_id: ids.genre });
    await trx('seats').insert({
      id: ids.seat, room_id: ids.room, label: 'A1', row_index: 0, column_index: 0, seat_type: 'vip',
    });
    await trx('price_rules').insert({
      id: ids.price, cinema_id: ids.cinema, format: '2D', seat_type: 'vip', amount: 100000,
    });
    await trx('showtimes').insert({
      id: ids.showtime, movie_id: ids.movie, room_id: ids.room, format: '2D', status: 'on_sale',
      starts_at: '2030-01-01T12:00:00Z', ends_at: '2030-01-01T14:00:00Z',
    });
    await trx('showtime_prices').insert({ showtime_id: ids.showtime, seat_type: 'vip', amount: 100000 });
    await assertion(trx, ids);
  } finally {
    await trx.rollback();
  }
}

describe('catalog migration on PostgreSQL', () => {
  it('tạo đúng 11 bảng và 21 index của catalog', async () => {
    const rows = await db('information_schema.tables')
      .where({ table_schema: schema, table_type: 'BASE TABLE' }).pluck('table_name');
    const actualTables = rows.filter((name) => !name.startsWith('knex_migrations'));
    expect(actualTables).toEqual(expect.arrayContaining(tables));
    const indexes = await db('pg_catalog.pg_indexes')
      .where({ schemaname: schema }).whereIn('tablename', tables).select('indexname', 'indexdef');
    expect(indexes).toHaveLength(21);
    expect(indexes.find((index) => index.indexname === 'movies_release_id_idx').indexdef)
      .toContain('release_date DESC, id');
  });

  it('apply lại không đổi schema; rollback và re-apply được trong schema tạm', async () => {
    const [, pending] = await db.migrate.latest();
    expect(pending).toEqual([]);
    await db.migrate.rollback();
    for (const name of tables) expect(await db.schema.hasTable(name)).toBe(false);
    await db.migrate.latest();
    for (const name of tables) expect(await db.schema.hasTable(name)).toBe(true);
  });

  it('không lưu mảng formats hay các field có thể suy ra', async () => {
    expect(await db.schema.hasColumn('rooms', 'formats')).toBe(false);
    expect(await db.schema.hasColumn('showtimes', 'cinema_id')).toBe(false);
    expect(await db.schema.hasColumn('seats', 'capacity')).toBe(false);
    expect(await db.schema.hasColumn('seats', 'is_booked')).toBe(false);
  });

  it('lưu dữ liệu liên kết hợp lệ, default và timestamp có múi giờ', async () => {
    await withCatalog(async (trx, ids) => {
      const movie = await trx('movies').where({ id: ids.movie }).first();
      expect(movie.trailer_url).toBeNull();
      expect(movie.is_active).toBe(true);
      expect(movie.created_at).toBeInstanceOf(Date);
      const [draft] = await trx('showtimes').insert({
        id: randomUUID(), movie_id: ids.movie, room_id: ids.room, format: '2D',
        starts_at: '2030-01-02T19:30:00+07:00', ends_at: '2030-01-02T21:30:00+07:00',
      }).returning('*');
      expect(draft.status).toBe('draft');
      expect(draft.starts_at.toISOString()).toBe('2030-01-02T12:30:00.000Z');
    });
  });

  it('dùng statement_timeout trên các connection lấy từ pool', async () => {
    const results = await Promise.all([
      db.raw('SHOW statement_timeout'), db.raw('SHOW statement_timeout'),
    ]);
    for (const { rows } of results) expect(rows[0].statement_timeout).toBe('5s');
  });

  it.each([
    ['tên phòng trong rạp', (trx, ids) => trx('rooms').insert({
      id: randomUUID(), cinema_id: ids.cinema, name: 'Room 1',
    })],
    ['tên thể loại', (trx) => trx('genres').insert({
      id: randomUUID(), name: 'Adventure',
    })],
    ['nhãn ghế trong phòng', (trx, ids) => trx('seats').insert({
      id: randomUUID(), room_id: ids.room, label: 'A1',
      row_index: 1, column_index: 1, seat_type: 'standard',
    })],
    ['vị trí ghế trong phòng', (trx, ids) => trx('seats').insert({
      id: randomUUID(), room_id: ids.room, label: 'A2',
      row_index: 0, column_index: 0, seat_type: 'standard',
    })],
    ['định dạng của phòng', (trx, ids) => trx('room_formats').insert({
      room_id: ids.room, format: '2D',
    })],
    ['thể loại của phim', (trx, ids) => trx('movie_genres').insert({
      movie_id: ids.movie, genre_id: ids.genre,
    })],
    ['tổ hợp giá dù inactive', (trx, ids) => trx('price_rules').insert({
      id: randomUUID(), cinema_id: ids.cinema, format: '2D',
      seat_type: 'vip', amount: 120000, is_active: false,
    })],
    ['giá của suất', (trx, ids) => trx('showtime_prices').insert({
      showtime_id: ids.showtime, seat_type: 'vip', amount: 120000,
    })],
  ])('chặn trùng %s', async (label, insert) => {
    await withCatalog(async (trx, ids) => {
      await expect(insert(trx, ids)).rejects.toHaveProperty('code', '23505');
    });
  });

  it.each([
    ['phòng → rạp', 'rooms', 'cinema_id', 'room'],
    ['ghế → phòng', 'seats', 'room_id', 'seat'],
    ['giá → rạp', 'price_rules', 'cinema_id', 'price'],
    ['suất → phim', 'showtimes', 'movie_id', 'showtime'],
    ['suất → phòng', 'showtimes', 'room_id', 'showtime'],
  ])('chặn FK sai %s', async (label, table, column, key) => {
    await withCatalog(async (trx, ids) => {
      await expect(trx(table).where({ id: ids[key] }).update({ [column]: randomUUID() }))
        .rejects.toHaveProperty('code', '23503');
    });
  });

  it('chặn format hợp lệ nhưng không thuộc phòng của suất', async () => {
    await withCatalog(async (trx, ids) => {
      await expect(trx('showtimes').where({ id: ids.showtime }).update({ format: '3D' }))
        .rejects.toHaveProperty('code', '23503');
    });
  });

  it.each([
    ['giá ghế bằng 0', 'price_rules', 'price', { amount: 0 }],
    ['combo âm', 'combos', 'combo', { price: -1 }],
    ['thời lượng bằng 0', 'movies', 'movie', { duration_minutes: 0 }],
    ['loại ghế sai', 'seats', 'seat', { seat_type: 'unknown' }],
    ['hàng ghế âm', 'seats', 'seat', { row_index: -1 }],
    ['cột ghế vượt giới hạn', 'seats', 'seat', { column_index: 50 }],
    ['trạng thái sai', 'showtimes', 'showtime', { status: 'cancelled' }],
    ['thời gian kết thúc sai', 'showtimes', 'showtime', { ends_at: '2030-01-01T12:00:00Z' }],
    ['tên thể loại rỗng', 'genres', 'genre', { name: '   ' }],
    ['tên khóa chưa trim', 'rooms', 'room', { name: ' Room 1 ' }],
  ])('CHECK chặn %s', async (label, table, key, changes) => {
    await withCatalog(async (trx, ids) => {
      await expect(trx(table).where({ id: ids[key] }).update(changes))
        .rejects.toHaveProperty('code', '23514');
    });
  });

  it('chặn format ngoài miền giá trị', async () => {
    await withCatalog(async (trx, ids) => {
      await expect(trx('room_formats').insert({ room_id: ids.room, format: '4D' }))
        .rejects.toHaveProperty('code', '23514');
    });
  });

  it('chặn NULL ở thuộc tính phim bắt buộc', async () => {
    await withCatalog(async (trx, ids) => {
      await expect(trx('movies').where({ id: ids.movie }).update({ title: null }))
        .rejects.toHaveProperty('code', '23502');
    });
  });

  it.each([
    ['cinemas', 'cinema'], ['rooms', 'room'], ['genres', 'genre'],
    ['movies', 'movie'], ['showtimes', 'showtime'],
  ])('không cascade xóa %s đang có tham chiếu', async (table, key) => {
    await withCatalog(async (trx, ids) => {
      await expect(trx(table).where({ id: ids[key] }).del())
        .rejects.toHaveProperty('code', '23503');
    });
  });

  it('giữ format đã được suất completed tham chiếu', async () => {
    await withCatalog(async (trx, ids) => {
      await trx('showtimes').where({ id: ids.showtime }).update({ status: 'completed' });
      await expect(trx('room_formats').where({ room_id: ids.room, format: '2D' }).del())
        .rejects.toHaveProperty('code', '23503');
    });
  });

  it('đổi/xóa bảng giá không sửa snapshot giá suất', async () => {
    await withCatalog(async (trx, ids) => {
      await trx('price_rules').where({ id: ids.price }).update({ amount: 120000 });
      await trx('price_rules').where({ id: ids.price }).del();
      const price = await trx('showtime_prices').where({ showtime_id: ids.showtime }).first();
      expect(price.amount).toBe(100000);
    });
  });
});

describe('catalog demo seed on PostgreSQL', () => {
  it('nạp dữ liệu demo đúng quy mô và liên kết FK', async () => {
    const trx = await db.transaction();
    try {
      await seed(trx);
      for (const [table, expected] of Object.entries({
        cinemas: 3, genres: 8, movies: 30, combos: 6, rooms: 6,
        movie_genres: 60, price_rules: 27, room_formats: 12, seats: 480, showtimes: 500,
      })) {
        const [row] = await trx(table).count('* AS total');
        expect(Number(row.total)).toBe(expected);
      }
      const [published] = await trx('showtimes').whereNot('status', 'draft').count('* AS total');
      const [prices] = await trx('showtime_prices').count('* AS total');
      expect(Number(prices.total)).toBe(Number(published.total) * 3);
    } finally {
      await trx.rollback();
    }
  });

  it('chạy lại không đổi số dòng, ngày suất hoặc dữ liệu đã sửa', async () => {
    const trx = await db.transaction();
    try {
      await seed(trx);
      const first = await trx('movies').first();
      const shows = await trx('showtimes').select('id', 'starts_at').orderBy('id');
      await trx('movies').where({ id: first.id }).update({ title: 'Edited by user' });
      await seed(trx);
      expect((await trx('movies').where({ id: first.id }).first()).title).toBe('Edited by user');
      expect(await trx('showtimes').select('id', 'starts_at').orderBy('id')).toEqual(shows);
      const [count] = await trx('movies').count('* AS total');
      expect(Number(count.total)).toBe(30);
    } finally {
      await trx.rollback();
    }
  });

  it('catalog đã có dữ liệu thủ công thì bỏ qua toàn bộ seed', async () => {
    const trx = await db.transaction();
    try {
      await trx('genres').insert({ id: randomUUID(), name: 'Manual genre' });
      await seed(trx);
      const [genres] = await trx('genres').count('* AS total');
      const [cinemas] = await trx('cinemas').count('* AS total');
      expect(Number(genres.total)).toBe(1);
      expect(Number(cinemas.total)).toBe(0);
    } finally {
      await trx.rollback();
    }
  });

  it('nạp lỗi giữa chừng thì rollback, không để lại catalog nửa bộ', async () => {
    const trx = await db.transaction();
    try {
      await trx.schema.alterTable('movies', (table) => {
        table.check('duration_minutes < 0', [], 'seed_failure_check');
      });
      await expect(seed(trx)).rejects.toHaveProperty('code', '23514');
      const [row] = await trx('cinemas').count('* AS total');
      expect(Number(row.total)).toBe(0);
    } finally {
      await trx.rollback();
    }
  });

  it('hai tiến trình nạp đồng thời chỉ tạo một bộ dữ liệu', async () => {
    try {
      const results = await Promise.allSettled([seed(db), seed(db)]);
      expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled']);
      const [cinemas] = await db('cinemas').count('* AS total');
      const [shows] = await db('showtimes').count('* AS total');
      expect(Number(cinemas.total)).toBe(3);
      expect(Number(shows.total)).toBe(500);
    } finally {
      // Chỉ dọn dữ liệu trong schema tạm đã được kiểm tra ở beforeAll.
      await db.transaction(async (trx) => {
        for (const table of [...tables].reverse()) await trx(table).del();
      });
    }
  }, 30000);
});

describe('catalog reset on PostgreSQL', () => {
  const referenceTime = new Date('2030-01-10T05:30:00Z');

  it('khôi phục catalog theo cùng mốc giờ và dọn bản ghi phụ thuộc', async () => {
    const trx = await db.transaction();
    try {
      await resetCatalog(trx, referenceTime);
      const movie = await trx('movies').orderBy('id').first();
      const showtimes = await trx('showtimes').orderBy('id');
      const migrations = await trx('knex_migrations').orderBy('id');
      await trx.schema.createTable('e2e_booking_fixture', (table) => {
        table.increments('id');
        table.uuid('movie_id').references('id').inTable('movies');
      });
      await trx('e2e_booking_fixture').insert({ movie_id: movie.id });
      await trx('movies').where({ id: movie.id }).update({ title: 'Edited during E2E' });
      await trx('genres').insert({ id: randomUUID(), name: 'Created during E2E' });

      await resetCatalog(trx, referenceTime);

      expect(await trx('movies').where({ id: movie.id }).first()).toEqual(movie);
      expect(movie.created_at).toEqual(referenceTime);
      expect(await trx('showtimes').orderBy('id')).toEqual(showtimes);
      expect(await trx('genres').where({ name: 'Created during E2E' }).first()).toBeUndefined();
      expect(await trx('e2e_booking_fixture')).toEqual([]);
      const [booking] = await trx('e2e_booking_fixture').insert({ movie_id: movie.id }).returning('id');
      expect(booking.id).toBe(1);
      expect(await trx('knex_migrations').orderBy('id')).toEqual(migrations);
    } finally {
      await trx.rollback();
    }
  });

  it('khôi phục dữ liệu cũ nếu seed thất bại sau khi xóa', async () => {
    const trx = await db.transaction();
    try {
      const genre = { id: randomUUID(), name: 'Previous data' };
      await trx('genres').insert(genre);
      await trx.schema.alterTable('movies', (table) => {
        table.check('duration_minutes < 0', [], 'reset_failure_check');
      });

      await expect(resetCatalog(trx, referenceTime)).rejects.toHaveProperty('code', '23514');
      expect(await trx('genres').select('id', 'name')).toEqual([genre]);
    } finally {
      await trx.rollback();
    }
  });
});

describe('booking demo on PostgreSQL', () => {
  it('replaces the B2 fixtures, preserves other data and keeps the rolling schedule bookable', async () => {
    const reference = new Date('2030-01-10T05:30:00Z');
    const trx = await db.transaction();
    try {
      await resetCatalog(trx, reference);
      await seedDemoUsers(trx);
      const oldMovie = await trx('movies').orderBy('id').first();
      const manualMovie = { ...oldMovie, id: randomUUID(), title: 'Phim nhập thủ công' };
      await trx('movies').insert(manualMovie);
      const result = await seedBookingDemo(trx, reference);
      expect(result).toEqual({
        movies: 10, provinces: 34, cinemas: 68, rooms: 136, seats: 7344, combos: 3,
        legacyRemoved: { movies: 30, cinemas: 3, showtimes: 500, combos: 6 },
        legacyHidden: { movies: 0, cinemas: 0, rooms: 0, combos: 0 },
        showtimesInserted: 2856, from: '2030-01-11', through: '2030-01-17',
      });
      expect(await trx('movies').where({ id: oldMovie.id }).first()).toBeUndefined();
      expect(await trx('movies').where({ id: manualMovie.id }).first('title')).toEqual({ title: manualMovie.title });
      const managerCinema = await trx('users as u').join('cinemas as c', 'c.id', 'u.cinema_id')
        .where('u.email', 'manager.a@cinema.local').first('c.name', 'c.city');
      expect(managerCinema).toEqual({ name: 'Cinema Demo Hồ Chí Minh · Trung tâm', city: 'Hồ Chí Minh' });
      await seedDemoUsers(trx);
      expect(await trx('users').where('email', 'manager.a@cinema.local').first('cinema_id'))
        .toEqual({ cinema_id: '91000000-0000-4000-8000-00000000009e' });

      const movie = await trx('movies').where({ title: 'Coco' }).first();
      const showtimes = createShowtimeService(trx, { now: () => reference });
      const { data, pagination } = await showtimes.listPublicShowtimes({
        movieId: movie.id, sort: 'startsAt:asc', page: 1, pageSize: 20,
      });
      expect(pagination.total).toBeGreaterThan(100);
      const [show] = data;
      const resultDetails = await showtimes.getShowtime(show.id);
      expect(resultDetails.seatPrices.map(({ seatType }) => seatType).sort()).toEqual(['double', 'standard', 'vip']);
      const { seats } = await showtimes.getSeatMap(show.id);
      expect(seats).toHaveLength(54);
      expect(seats.find(({ seatType }) => seatType === 'double').capacity).toBe(2);
      const holdService = createHoldService(trx, { tokenSecret: 'test-booking-demo-secret', now: () => reference });
      const hold = await holdService.createHold({
        showtimeId: show.id, seatIds: seats.slice(0, 2).map(({ id }) => id),
        idempotencyKey: randomUUID(), ip: '127.0.0.1',
      });
      expect(hold.seatIds).toHaveLength(2);

      expect((await seedBookingDemo(trx, reference)).showtimesInserted).toBe(0);
      const customShowtimeId = randomUUID();
      await trx('showtimes').insert({
        id: customShowtimeId, movie_id: movie.id, room_id: show.roomId, format: '2D',
        starts_at: '2030-01-18T04:00:00Z', ends_at: '2030-01-18T05:46:00Z', status: 'draft',
      });
      const next = await seedBookingDemo(trx, new Date('2030-01-11T05:30:00Z'));
      expect(next.showtimesInserted).toBe(407);
      expect(await trx('showtimes').where({ id: customShowtimeId }).first('status')).toEqual({ status: 'draft' });
      expect(await trx('seat_holds').where({ id: hold.holdId }).first('status')).toEqual({ status: 'active' });
      expect((await showtimes.getShowtime(show.id)).seatPrices).toEqual(resultDetails.seatPrices);
    }
    finally {
      await trx.rollback();
    }
  }, 30000);

  it('hides B2 rows that bookings or manual showtimes still use instead of failing', async () => {
    const reference = new Date('2030-01-10T05:30:00Z');
    const trx = await db.transaction();
    try {
      await resetCatalog(trx, reference);
      await seedDemoUsers(trx);
      const booked = await trx('showtimes').orderBy('id').first();
      const { cinema_id: cinemaId } = await trx('rooms').where({ id: booked.room_id }).first();
      const seat = await trx('seats').where({ room_id: booked.room_id }).orderBy('id').first();
      const combo = await trx('combos').orderBy('id').first();
      const manualId = randomUUID();
      await trx('showtimes').insert({
        id: manualId, movie_id: booked.movie_id, room_id: booked.room_id, format: booked.format,
        starts_at: '2030-02-01T04:00:00Z', ends_at: '2030-02-01T06:00:00Z', status: 'on_sale',
      });
      const holdId = randomUUID();
      const bookingId = randomUUID();
      await trx('seat_holds').insert({
        id: holdId, showtime_id: booked.id, token_hash: randomUUID(), ip_hash: 'x', idempotency_key: randomUUID(),
        status: 'converted', initial_expires_at: reference,
      });
      await trx('bookings').insert({
        id: bookingId, booking_code: 'DEMO0001', hold_id: holdId, showtime_id: booked.id, idempotency_key: randomUUID(),
        request_hash: 'x', contact_name: 'Khách', contact_email: 'khach@example.com', status: 'confirmed',
        seat_total: 1000, combo_total: 1000, total_amount: 2000,
        payment_expires_at: reference, paid_at: reference, confirmed_at: reference,
      });
      await trx('booking_seats').insert({
        booking_id: bookingId, seat_id: seat.id, label: seat.label, seat_type: seat.seat_type, unit_price: 1000,
      });
      await trx('booking_combos').insert({
        booking_id: bookingId, combo_id: combo.id, name: combo.name, unit_price: 1000, quantity: 1,
      });

      const result = await seedBookingDemo(trx, reference);
      expect(result.legacyRemoved).toEqual({ movies: 29, cinemas: 2, showtimes: 499, combos: 5 });
      expect(result.legacyHidden).toEqual({ movies: 1, cinemas: 1, rooms: 1, combos: 1 });
      expect(result.showtimesInserted).toBe(2856);

      expect(await trx('bookings').where({ id: bookingId }).first('status')).toEqual({ status: 'confirmed' });
      expect(await trx('showtimes').whereIn('id', [booked.id, manualId])).toHaveLength(2);
      for (const [table, id] of [
        ['movies', booked.movie_id], ['rooms', booked.room_id], ['cinemas', cinemaId], ['combos', combo.id],
      ]) {
        expect(await trx(table).where({ id }).first('is_active')).toEqual({ is_active: false });
      }
      const publicShowtimes = createShowtimeService(trx, { now: () => reference });
      const { pagination } = await publicShowtimes.listPublicShowtimes({
        cinemaId, sort: 'startsAt:asc', page: 1, pageSize: 20,
      });
      expect(pagination.total).toBe(0);
      // Chạy lại để bổ sung ngày mới không ẩn hay xóa thêm gì.
      const again = await seedBookingDemo(trx, reference);
      expect(again).toMatchObject({
        showtimesInserted: 0, legacyRemoved: { movies: 0, cinemas: 0 }, legacyHidden: { movies: 0, cinemas: 0, rooms: 0, combos: 0 },
      });
    } finally {
      await trx.rollback();
    }
  }, 30000);
});
