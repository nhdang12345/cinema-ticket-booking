import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { createReportRouter } from '../../src/modules/reports/router.js';
import * as s from '../../src/modules/reports/schemas.js';

const schema = `tv4_e4_${randomUUID().replaceAll('-', '')}`;
const jwtConfig = {
  JWT_ACCESS_SECRET: 'e4-integration-test-secret-at-least-32-bytes',
  JWT_ISSUER: 'cinema-api-test', JWT_AUDIENCE: 'cinema-web-test', JWT_ACCESS_TTL_SECONDS: 900,
};
const ids = Object.fromEntries(['cinemaA', 'cinemaB', 'cinemaC', 'closed', 'roomA', 'roomB', 'movie1', 'movie2', 'combo',
  'showIn', 'showLater', 'showDraft', 'showB'].map((key) => [key, randomUUID()]));
const RANGE = { from: '2030-01-10', to: '2030-01-12' };

let adminDb;
let db;
let app;
let created = false;
let seatsA;
let seatsB;
let tokens;

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test') throw new Error('Từ chối thao tác schema ngoài CSDL test');
}

/** Tạo đơn trực tiếp trong CSDL. seats: các ghế của phòng, mỗi ghế 100.000đ. */
async function addBooking({ showtimeId, seats, confirmedAt, status = 'confirmed', comboQuantity = 0 }) {
  const id = randomUUID();
  const holdId = randomUUID();
  const seatTotal = seats.length * 100_000;
  const comboTotal = comboQuantity * 50_000;
  await db('seat_holds').insert({
    id: holdId, showtime_id: showtimeId, token_hash: randomUUID(), ip_hash: 'x', idempotency_key: randomUUID(),
    status: 'converted', initial_expires_at: confirmedAt,
  });
  await db('bookings').insert({
    id, booking_code: id.slice(0, 8), hold_id: holdId, showtime_id: showtimeId, idempotency_key: randomUUID(),
    request_hash: 'x', contact_name: 'Khách', contact_email: 'khach@example.com', status,
    seat_total: seatTotal, combo_total: comboTotal, total_amount: seatTotal + comboTotal,
    payment_expires_at: confirmedAt,
    ...(status === 'pending_payment' ? {} : { paid_at: confirmedAt, confirmed_at: confirmedAt }),
  });
  await db('booking_seats').insert(seats.map((seatId, index) => (
    { booking_id: id, seat_id: seatId, label: `G${index}`, seat_type: 'standard', unit_price: 100_000 })));
  if (comboQuantity) {
    await db('booking_combos').insert({
      booking_id: id, combo_id: ids.combo, name: 'Combo', unit_price: 50_000, quantity: comboQuantity,
    });
  }
}

const get = (path, role = 'admin', query = {}) => request(app).get(`/api/admin/reports/${path}`)
  .query({ ...RANGE, ...query }).set('Authorization', `Bearer ${tokens[role]}`);

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase();
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  created = true;
  db = knex({ ...config, searchPath: [schema], pool: { ...config.pool, min: 0, max: 4 },
    migrations: { ...config.migrations, schemaName: schema } });
  await db.migrate.latest();
  app = createApp({ routes: [
    ['/api/admin', createAuthenticate(jwtConfig)], ['/api', createReportRouter({ db })],
  ] });
  const sign = (role, cinemaId = null) => signAccessToken({ id: randomUUID(), role, cinema_id: cinemaId }, jwtConfig);
  tokens = { admin: await sign('admin'), managerA: await sign('manager', ids.cinemaA) };

  await db('cinemas').insert([
    { id: ids.cinemaA, name: 'Rạp A', city: 'City', address: 'A' },
    { id: ids.cinemaB, name: 'Rạp B', city: 'City', address: 'B' },
    { id: ids.cinemaC, name: 'Rạp C chưa bán', city: 'City', address: 'C' },
    { id: ids.closed, name: 'Rạp đã đóng', city: 'City', address: 'D', is_active: false },
  ]);
  await db('rooms').insert([
    { id: ids.roomA, cinema_id: ids.cinemaA, name: 'P1' }, { id: ids.roomB, cinema_id: ids.cinemaB, name: 'P1' },
  ]);
  await db('room_formats').insert([ids.roomA, ids.roomB].map((id) => ({ room_id: id, format: '2D' })));
  const makeSeats = async (roomId, count) => {
    const rows = Array.from({ length: count }, (_, index) => (
      { id: randomUUID(), room_id: roomId, label: `A${index + 1}`, row_index: 0, column_index: index, seat_type: 'standard' }));
    await db('seats').insert(rows);
    return rows.map(({ id }) => id);
  };
  seatsA = await makeSeats(ids.roomA, 10);
  seatsB = await makeSeats(ids.roomB, 4);
  await db('movies').insert(['movie1', 'movie2'].map((key) => ({
    id: ids[key], title: `Phim ${key.at(-1)}`, synopsis: 'x', duration_minutes: 90, release_date: '2029-12-01', poster_url: 'https://example.com/a.jpg',
  })));
  await db('combos').insert({ id: ids.combo, name: 'Combo', description: 'x', price: 50_000, image_url: 'https://example.com/a.jpg' });
  const show = (key, movie, room, startsAt, status = 'on_sale') => ({
    id: ids[key], movie_id: ids[movie], room_id: ids[room], format: '2D', status,
    starts_at: startsAt, ends_at: new Date(Date.parse(startsAt) + 90 * 60_000),
  });
  await db('showtimes').insert([
    show('showIn', 'movie1', 'roomA', '2030-01-11T12:00:00Z'),
    show('showLater', 'movie2', 'roomA', '2030-01-20T12:00:00Z'),
    show('showDraft', 'movie1', 'roomA', '2030-01-12T03:00:00Z', 'draft'),
    show('showB', 'movie1', 'roomB', '2030-01-12T12:00:00Z', 'completed'),
  ]);

  // Trong khoảng: 00:30 ngày 10 và 23:30 ngày 12, giờ Việt Nam.
  await addBooking({ showtimeId: ids.showIn, seats: seatsA.slice(0, 3), confirmedAt: '2030-01-09T17:30:00Z', comboQuantity: 2 });
  await addBooking({ showtimeId: ids.showB, seats: seatsB.slice(0, 1), confirmedAt: '2030-01-12T16:30:00Z' });
  // Mua trong khoảng cho suất ở tương lai: có doanh thu, không vào tỉ lệ lấp đầy.
  await addBooking({ showtimeId: ids.showLater, seats: seatsA.slice(0, 2), confirmedAt: '2030-01-12T01:00:00Z' });
  // Mua trước khoảng cho suất trong khoảng: chỉ vào tỉ lệ lấp đầy.
  await addBooking({ showtimeId: ids.showIn, seats: seatsA.slice(3, 5), confirmedAt: '2030-01-09T16:59:59Z' });
  // Đúng 00:00 ngày 13: ngoài khoảng.
  await addBooking({ showtimeId: ids.showLater, seats: seatsA.slice(2, 3), confirmedAt: '2030-01-12T17:00:00Z' });
  // Không được tính ở đâu cả.
  await addBooking({ showtimeId: ids.showIn, seats: seatsA.slice(5, 7), confirmedAt: '2030-01-11T05:00:00Z', status: 'cancelled' });
  await addBooking({ showtimeId: ids.showIn, seats: seatsA.slice(7, 8), confirmedAt: '2030-01-11T05:00:00Z', status: 'pending_payment' });
});

afterAll(async () => {
  try {
    if (db) await db.destroy();
  } finally {
    if (adminDb) {
      try {
        if (created) await adminDb.raw('DROP SCHEMA ?? CASCADE', [schema]);
      } finally { await adminDb.destroy(); }
    }
  }
});

describe('E4 báo cáo trên PostgreSQL', () => {
  it('tổng quan toàn hệ thống', async () => {
    const { body } = await get('summary').expect('Cache-Control', 'no-store').expect(200);
    expect(s.summaryDto.parse(body).data).toEqual({
      revenue: 700_000, ticketsSold: 6, bookings: 3, comboRevenue: 100_000,
      occupancyRate: 0.4286, // (3 + 2 + 1) / (10 + 4)
    });
  });

  it('manager chỉ thấy rạp của mình, admin lọc theo rạp ra cùng kết quả', async () => {
    const expected = { revenue: 600_000, ticketsSold: 5, bookings: 2, comboRevenue: 100_000, occupancyRate: 0.5 };
    expect((await get('summary', 'managerA').expect(200)).body.data).toEqual(expected);
    expect((await get('summary', 'managerA', { cinemaId: ids.cinemaA.toUpperCase() }).expect(200)).body.data).toEqual(expected);
    expect((await get('summary', 'admin', { cinemaId: ids.cinemaA }).expect(200)).body.data).toEqual(expected);
    await get('summary', 'managerA', { cinemaId: ids.cinemaB }).expect(404);

    const cinemas = (await get('by-cinema', 'managerA').expect(200)).body.data;
    expect(cinemas.map(({ name }) => name)).toEqual(['Rạp A']);
    const movies = (await get('top-movies', 'managerA').expect(200)).body.data;
    expect(movies.find(({ title }) => title === 'Phim 1').ticketsSold).toBe(3);
  });

  it('chia ngày theo giờ Việt Nam và đủ cả ngày không bán được', async () => {
    const { body } = await get('revenue-by-day').expect(200);
    expect(s.revenueByDayDto.parse(body).data).toEqual([
      { date: '2030-01-10', revenue: 400_000, ticketsSold: 3 },
      { date: '2030-01-11', revenue: 0, ticketsSold: 0 },
      { date: '2030-01-12', revenue: 300_000, ticketsSold: 3 },
    ]);
  });

  it('xếp hạng phim theo doanh thu và áp dụng limit', async () => {
    const { body } = await get('top-movies').expect(200);
    expect(s.topMoviesDto.parse(body).data).toEqual([
      { movieId: ids.movie1, title: 'Phim 1', revenue: 500_000, ticketsSold: 4, occupancyRate: 0.4286 },
      { movieId: ids.movie2, title: 'Phim 2', revenue: 200_000, ticketsSold: 2, occupancyRate: 0 },
    ]);
    expect((await get('top-movies', 'admin', { limit: 1 }).expect(200)).body.data).toHaveLength(1);
  });

  it('theo rạp có cả rạp chưa bán được vé, bỏ rạp đã đóng không có số liệu', async () => {
    const { body } = await get('by-cinema').expect(200);
    expect(s.byCinemaDto.parse(body).data).toEqual([
      { cinemaId: ids.cinemaA, name: 'Rạp A', revenue: 600_000, ticketsSold: 5, occupancyRate: 0.5 },
      { cinemaId: ids.cinemaB, name: 'Rạp B', revenue: 100_000, ticketsSold: 1, occupancyRate: 0.25 },
      { cinemaId: ids.cinemaC, name: 'Rạp C chưa bán', revenue: 0, ticketsSold: 0, occupancyRate: 0 },
    ]);
  });

  it('khoảng không có dữ liệu trả 0 thay vì lỗi', async () => {
    const empty = { from: '2031-01-01', to: '2031-12-31' };
    expect((await get('summary', 'admin', empty).expect(200)).body.data)
      .toEqual({ revenue: 0, ticketsSold: 0, bookings: 0, comboRevenue: 0, occupancyRate: 0 });
    expect((await get('revenue-by-day', 'admin', empty).expect(200)).body.data).toHaveLength(365);
    expect((await get('top-movies', 'admin', empty).expect(200)).body.data).toEqual([]);
  });

  it('các báo cáo khớp nhau về tổng doanh thu và số vé', async () => {
    const { revenue, ticketsSold } = (await get('summary')).body.data;
    for (const path of ['revenue-by-day', 'top-movies', 'by-cinema']) {
      const rows = (await get(path)).body.data;
      expect(rows.reduce((sum, row) => sum + row.revenue, 0)).toBe(revenue);
      expect(rows.reduce((sum, row) => sum + row.ticketsSold, 0)).toBe(ticketsSold);
    }
  });
});
