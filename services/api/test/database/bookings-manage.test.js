import { randomBytes, randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { createBookingManageRouter } from '../../src/modules/bookings/manage-router.js';
import { sha256 } from '../../src/modules/bookings/model.js';
import * as s from '../../src/modules/bookings/schemas.js';
import { createHoldService } from '../../src/modules/holds/service.js';

const schema = `tv3_d7_${randomUUID().replaceAll('-', '')}`;
const jwtConfig = {
  JWT_ACCESS_SECRET: 'd7-integration-test-secret-at-least-32-bytes',
  JWT_ISSUER: 'cinema-api-test',
  JWT_AUDIENCE: 'cinema-web-test',
  JWT_ACCESS_TTL_SECONDS: 900,
};
const MINUTE = 60_000;
const START = '2030-01-10T10:00:00.000Z';
const SHOW_STARTS = '2030-01-10T12:00:00.000Z';
const SHOW_ENDS = '2030-01-10T14:00:00.000Z';
const BOUNDARY = '2030-01-10T11:00:00.000Z';
const EMAIL = 'khach.hang@example.com';
let adminDb;
let db;
let created = false;
let ids;
// Hàng A có A1, A2, A10 để thứ tự cột khác thứ tự chữ; hàng B có B1.
let seats;
let tokens;
let clock;
let app;
const now = () => new Date(clock);
const later = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv3_d7_[a-f0-9]{32}$/.test(schema)) {
    throw new Error('Từ chối thao tác schema ngoài CSDL test');
  }
}

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase();
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  created = true;
  // application_name giúp chỉ đếm các kết nối đang chờ khóa của chính bộ test này.
  db = knex({ ...config, connection: { ...config.connection, application_name: schema }, searchPath: [schema],
    pool: { ...config.pool, min: 0, max: 8 }, migrations: { ...config.migrations, schemaName: schema } });
  await db.migrate.latest();
  const authenticate = createAuthenticate(jwtConfig);
  app = createApp({ routes: [
    ['/api/admin', authenticate],
    ['/api', createBookingManageRouter({ db, authenticate, now })],
  ] });
});

afterAll(async () => {
  try {
    if (db) await db.destroy();
  } finally {
    if (adminDb) {
      try {
        if (created) {
          await assertTestDatabase();
          await adminDb.raw('DROP SCHEMA ?? CASCADE', [schema]);
        }
      } finally { await adminDb.destroy(); }
    }
  }
});

beforeEach(async () => {
  clock = START;
  ids = Object.fromEntries(['cinema', 'otherCinema', 'room', 'otherRoom', 'movie', 'combo', 'show', 'show2', 'draft',
    'otherShow', 'customer', 'customer2', 'staff', 'manager', 'admin', 'otherStaff', 'otherManager',
  ].map((key) => [key, randomUUID()]));
  seats = { A1: randomUUID(), A2: randomUUID(), A10: randomUUID(), B1: randomUUID(), other: randomUUID() };
  await db.transaction(async (trx) => {
    for (const table of ['booking_jobs', 'tickets', 'booking_combos', 'booking_seats', 'bookings', 'seat_hold_seats',
      'seat_holds', 'showtime_prices', 'showtimes', 'seats', 'room_formats', 'users', 'rooms', 'movies', 'combos',
      'cinemas']) await trx(table).del();
    await trx('cinemas').insert([
      { id: ids.cinema, name: 'Cinema A', city: 'City', address: 'Address A' },
      { id: ids.otherCinema, name: 'Cinema B', city: 'City', address: 'Address B' },
    ]);
    await trx('rooms').insert([
      { id: ids.room, cinema_id: ids.cinema, name: 'Room 1' },
      { id: ids.otherRoom, cinema_id: ids.otherCinema, name: 'Room 2' },
    ]);
    await trx('room_formats').insert([ids.room, ids.otherRoom].map((room_id) => ({ room_id, format: '2D' })));
    await trx('movies').insert({ id: ids.movie, title: 'Movie', synopsis: 'Synopsis', duration_minutes: 120,
      release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' });
    const seat = (key, row_index, column_index, room_id = ids.room) => ({
      id: seats[key], room_id, label: key === 'other' ? 'A1' : key, row_index, column_index, seat_type: 'standard',
    });
    await trx('seats').insert([seat('B1', 1, 0), seat('A10', 0, 9), seat('A2', 0, 1), seat('A1', 0, 0),
      seat('other', 0, 0, ids.otherRoom)]);
    const showtime = (id, room_id, starts_at, status = 'on_sale') => ({
      id, movie_id: ids.movie, room_id, format: '2D', starts_at, ends_at: later(starts_at, 120 * MINUTE), status,
    });
    await trx('showtimes').insert([
      showtime(ids.show, ids.room, SHOW_STARTS),
      showtime(ids.show2, ids.room, '2030-01-10T18:00:00Z'),
      showtime(ids.draft, ids.room, '2030-01-10T15:00:00Z', 'draft'),
      showtime(ids.otherShow, ids.otherRoom, SHOW_STARTS),
    ]);
    await trx('showtime_prices').insert([ids.show, ids.show2, ids.otherShow].map((showtime_id) => ({
      showtime_id, seat_type: 'standard', amount: 80000,
    })));
    await trx('combos').insert({ id: ids.combo, name: 'Combo bắp nước', description: 'Mô tả', price: 50000,
      image_url: 'https://example.com/combo.jpg' });
    const user = (key, role = 'customer', cinema_id = null) => ({
      id: ids[key], email: `${key.toLowerCase()}@example.com`, password_hash: 'x', full_name: key, role, cinema_id,
    });
    const users = [user('customer'), user('customer2'), user('admin', 'admin'),
      user('staff', 'staff', ids.cinema), user('manager', 'manager', ids.cinema),
      user('otherStaff', 'staff', ids.otherCinema), user('otherManager', 'manager', ids.otherCinema)];
    await trx('users').insert(users);
    tokens = Object.fromEntries(await Promise.all(users.map(async (row) => [
      row.full_name, `Bearer ${await signAccessToken(row, jwtConfig)}`,
    ])));
  });
});

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const randomCode = () => Array.from(randomBytes(10), (byte) => CODE_ALPHABET[byte % 32]).join('');

/** Ghi thẳng một đơn đúng như D6 để lại ở trạng thái đó. */
async function seedBooking({
  status = 'pending_payment', userId = null, seatKeys = ['A1'], showtimeId = ids.show, createdAt = START, id = randomUUID(),
  paidAt = status === 'confirmed' ? START : null, refundStatus = 'none', checkedIn = [], combo = false, name = 'Nguyễn Văn A',
  email = EMAIL,
} = {}) {
  const holdId = randomUUID();
  const expiresAt = later(START, 10 * MINUTE);
  const active = ['pending_payment', 'confirmed'].includes(status);
  const code = randomCode();
  const qr = Object.fromEntries(seatKeys.map((key) => [key, randomBytes(32).toString('base64url')]));
  await db.transaction(async (trx) => {
    await trx('seat_holds').insert({
      id: holdId, showtime_id: showtimeId, user_id: userId, token_hash: sha256(holdId), ip_hash: sha256('ip'),
      idempotency_key: randomUUID(), status: 'converted', initial_expires_at: expiresAt,
      expires_at: status === 'confirmed' ? null : expiresAt,
    });
    await trx('seat_hold_seats').insert(seatKeys.map((key) => ({
      hold_id: holdId, showtime_id: showtimeId, seat_id: seats[key], is_active: active,
    })));
    const seatTotal = seatKeys.length * 80000;
    const comboTotal = combo ? 100000 : 0;
    await trx('bookings').insert({
      id, booking_code: code, hold_id: holdId, showtime_id: showtimeId, user_id: userId, idempotency_key: randomUUID(),
      request_hash: sha256('body'), contact_name: name, contact_email: email, contact_phone: '0901234567', status,
      refund_status: refundStatus, seat_total: seatTotal, combo_total: comboTotal, total_amount: seatTotal + comboTotal,
      payment_expires_at: expiresAt, paid_at: paidAt, confirmed_at: status === 'confirmed' ? START : null,
      cancelled_at: status === 'cancelled' ? START : null, created_at: createdAt,
    });
    await trx('booking_seats').insert(seatKeys.map((key) => ({
      booking_id: id, seat_id: seats[key], label: key === 'other' ? 'A1' : key, seat_type: 'standard', unit_price: 80000,
    })));
    if (combo) {
      await trx('booking_combos').insert({
        booking_id: id, combo_id: ids.combo, name: 'Combo bắp nước', unit_price: 50000, quantity: 2,
      });
    }
    if (paidAt) {
      await trx('tickets').insert(seatKeys.map((key) => ({
        id: randomUUID(), booking_id: id, seat_id: seats[key], qr_token_hash: sha256(qr[key]),
        status: checkedIn.includes(key) ? 'checked_in' : active ? 'issued' : 'void',
        checked_in_at: checkedIn.includes(key) ? START : null,
      })));
    }
  });
  return { id, code, holdId, qr, email };
}

function call(method, path, { as, body } = {}) {
  const req = request(app)[method](`/api${path}`);
  if (as) req.set('Authorization', tokens[as]);
  return body === undefined ? req : req.send(body);
}
const guest = (action, booking, patch = {}) => call('post', `/bookings/${action}`, {
  body: { bookingCode: booking.code, email: booking.email, ...patch },
});
const cancelMine = (booking, as = 'customer') => call('post', `/me/bookings/${booking.id}/cancel`, { as });
const checkIn = (qrToken, { showtimeId = ids.show, as = 'staff' } = {}) => call(
  'post', `/admin/showtimes/${showtimeId}/check-ins`, { as, body: { qrToken } },
);
function expectOk(res, dto) {
  expect(res.body.error).toBeUndefined();
  expect(res.status).toBe(200);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(dto.safeParse(res.body).error).toBeUndefined();
  return res.body.data;
}
function expectError(res, status, code) {
  expect([res.status, res.body.error?.code]).toEqual([status, code]);
  expect(res.headers['cache-control']).toBe('no-store');
}
const bookingRow = (booking) => db('bookings').where({ id: booking.id }).first();
const ticketStatuses = (booking) => db('tickets').where({ booking_id: booking.id }).orderBy('id').pluck('status');
const activeClaims = (booking) => db('seat_hold_seats').where({ hold_id: booking.holdId, is_active: true });
const jobs = () => db('booking_jobs').select('booking_id', 'kind');
const codes = (res) => res.body.data.map((item) => item.bookingCode);

async function waitForWaiters(expected) {
  for (let i = 0; i < 300; i++) {
    const { rows } = await adminDb.raw(
      "SELECT count(*)::int AS total FROM pg_stat_activity WHERE application_name = ? AND wait_event_type = 'Lock'",
      [schema],
    );
    if (rows[0].total >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Không đủ ${expected} request chờ khóa`);
}
// Giữ khóa đơn, xếp từng request vào hàng chờ theo đúng thứ tự, rồi nhả khóa.
async function queued(booking, operations, beforeCommit) {
  const blocker = await db.transaction();
  const pending = [];
  try {
    await blocker('bookings').where({ id: booking.id }).forUpdate();
    for (const operation of operations) {
      pending.push(operation().then((res) => res));
      await waitForWaiters(pending.length);
    }
    await beforeCommit?.();
    await blocker.commit();
    return await Promise.all(pending);
  } finally {
    if (!blocker.isCompleted()) await blocker.rollback();
    await Promise.allSettled(pending);
  }
}

describe('D7 tra cứu bằng mã đơn và email', () => {
  it('trả đủ thông tin đơn nhưng không có họ tên, số điện thoại, email đầy đủ hay ID đơn', async () => {
    const booking = await seedBooking({ status: 'confirmed', seatKeys: ['A10', 'A2'], combo: true });
    const res = await guest('lookup', booking, { bookingCode: ` ${booking.code.toLowerCase()} `, email: EMAIL.toUpperCase() });
    const data = expectOk(res, s.dataDto(s.bookingLookupDto));
    expect(data).toMatchObject({
      bookingCode: booking.code, status: 'confirmed', refundStatus: 'none', maskedEmail: 'k***@example.com', canCancel: true,
      seatTotal: 160000, comboTotal: 100000, totalAmount: 260000,
      showtime: { id: ids.show, movieTitle: 'Movie', cinemaName: 'Cinema A', roomName: 'Room 1', startsAt: SHOW_STARTS },
      combos: [{ comboId: ids.combo, quantity: 2, unitPrice: 50000 }],
    });
    expect(data.seats.map((seat) => seat.label)).toEqual(['A2', 'A10']);
    expect(data.tickets.map((ticket) => [ticket.seatLabel, ticket.status])).toEqual([['A2', 'issued'], ['A10', 'issued']]);
    for (const secret of ['Nguyễn Văn A', '0901234567', EMAIL, booking.id, ...Object.values(booking.qr)]) {
      expect(res.text).not.toContain(secret);
    }
  });

  it('sai mã và sai email nhận response giống hệt nhau', async () => {
    const booking = await seedBooking();
    const wrongCode = await guest('lookup', booking, { bookingCode: randomCode() });
    const wrongEmail = await guest('lookup', booking, { email: 'khac@example.com' });
    const bothWrong = await guest('lookup', booking, { bookingCode: randomCode(), email: 'khac@example.com' });
    expectError(wrongCode, 404, 'NOT_FOUND');
    for (const res of [wrongEmail, bothWrong]) {
      expect(res.status).toBe(wrongCode.status);
      expect(res.text).toBe(wrongCode.text);
    }
  });

  it('đơn của tài khoản tra cứu được nhưng canCancel là false vì không hủy được bằng mã', async () => {
    const booking = await seedBooking({ userId: ids.customer });
    expect(expectOk(await guest('lookup', booking), s.dataDto(s.bookingLookupDto)).canCancel).toBe(false);
    const mine = await call('get', `/me/bookings/${booking.id}`, { as: 'customer' });
    expect(expectOk(mine, s.dataDto(s.bookingDetailDto)).canCancel).toBe(true);
  });

  it('đơn chờ thanh toán tới đúng hạn được trả là expired', async () => {
    const booking = await seedBooking();
    clock = later(START, 10 * MINUTE - 1);
    expect((await guest('lookup', booking)).body.data).toMatchObject({ status: 'pending_payment', canCancel: true });
    clock = later(START, 10 * MINUTE);
    expect((await guest('lookup', booking)).body.data).toMatchObject({ status: 'expired', canCancel: false });
  });
});

describe('D7 đơn của tôi', () => {
  it('chủ đơn xem được chi tiết; đơn của người khác, của khách vãng lai và ID lạ đều 404', async () => {
    const mine = await seedBooking({ userId: ids.customer });
    const data = expectOk(await call('get', `/me/bookings/${mine.id}`, { as: 'customer' }), s.dataDto(s.bookingDetailDto));
    expect(data).toMatchObject({ id: mine.id, contact: { fullName: 'Nguyễn Văn A', email: EMAIL, phone: '0901234567' } });

    const theirs = await seedBooking({ userId: ids.customer2, seatKeys: ['A2'] });
    const anonymous = await seedBooking({ seatKeys: ['B1'] });
    for (const booking of [theirs, anonymous, { id: randomUUID() }]) {
      expectError(await call('get', `/me/bookings/${booking.id}`, { as: 'customer' }), 404, 'NOT_FOUND');
      expectError(await cancelMine(booking), 404, 'NOT_FOUND');
    }
    expect((await bookingRow(theirs)).status).toBe('pending_payment');
    expect((await bookingRow(anonymous)).status).toBe('pending_payment');
    expect(codes(await call('get', '/me/bookings', { as: 'customer' }))).toEqual([mine.code]);
  });

  it('phân trang ổn định khi nhiều đơn tạo cùng lúc, cả hai chiều sắp xếp', async () => {
    const same = await Promise.all(Array.from({ length: 5 }, () => seedBooking({ userId: ids.customer, status: 'expired' })));
    const oldest = await seedBooking({ userId: ids.customer, status: 'expired', createdAt: later(START, -MINUTE) });
    const newest = await seedBooking({ userId: ids.customer, status: 'expired', createdAt: later(START, MINUTE) });
    const byId = same.sort((a, b) => (a.id < b.id ? -1 : 1)).map((booking) => booking.code);
    const ascending = [oldest.code, ...byId, newest.code];
    for (const [sort, expected] of [['createdAt:asc', ascending], ['createdAt:desc', ascending.toReversed()]]) {
      const seen = [];
      for (const page of [1, 2, 3, 4]) {
        const res = await call('get', `/me/bookings?page=${page}&pageSize=3&sort=${sort}`, { as: 'customer' });
        expectOk(res, s.listDto(s.bookingListItemDto));
        expect(res.body.pagination).toEqual({ page, pageSize: 3, total: 7, totalPages: 3 });
        seen.push(...codes(res));
      }
      expect(seen).toEqual(expected);
    }
    expect(codes(await call('get', '/me/bookings', { as: 'customer' }))).toEqual(ascending.toReversed());
  });

  it('danh sách rỗng có totalPages bằng 0', async () => {
    const res = await call('get', '/me/bookings', { as: 'customer' });
    expect(res.body).toEqual({ data: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
  });

  it('lọc theo trạng thái hiệu lực: đơn chờ quá hạn thuộc expired; nhãn ghế theo sơ đồ', async () => {
    const seeded = {};
    for (const [index, status] of ['pending_payment', 'confirmed', 'payment_failed', 'expired', 'cancelled'].entries()) {
      seeded[status] = await seedBooking({
        userId: ids.customer, status, createdAt: later(START, index), seatKeys: status === 'confirmed' ? ['B1', 'A10', 'A2'] : ['A1'],
      });
    }
    const list = async (status) => {
      const res = await call('get', `/me/bookings?status=${status}`, { as: 'customer' });
      expectOk(res, s.listDto(s.bookingListItemDto));
      expect(res.body.data.every((item) => item.status === status)).toBe(true);
      expect(res.body.pagination.total).toBe(res.body.data.length);
      return res;
    };
    for (const status of Object.keys(seeded)) expect(codes(await list(status))).toEqual([seeded[status].code]);
    expect((await list('confirmed')).body.data[0].seatLabels).toEqual(['A2', 'A10', 'B1']);

    clock = later(START, 10 * MINUTE);
    expect(codes(await list('pending_payment'))).toEqual([]);
    expect(codes(await list('expired'))).toEqual([seeded.expired.code, seeded.pending_payment.code]);
  });
});

describe('D7 hủy đơn', () => {
  it('đơn chờ thanh toán: hủy, nhả ghế, không hoàn tiền; hủy lại nhận cùng kết quả', async () => {
    const booking = await seedBooking({ seatKeys: ['A1', 'A2'] });
    const holds = createHoldService(db, { tokenSecret: 'x'.repeat(32), now });
    const statuses = async () => {
      const { seats: list } = await holds.getAvailability(ids.show);
      return list.filter((seat) => [seats.A1, seats.A2].includes(seat.seatId)).map((seat) => seat.status);
    };
    expect(await statuses()).toEqual(['held', 'held']);
    const first = await guest('cancel', booking);
    expect(expectOk(first, s.dataDto(s.cancelDto)))
      .toEqual({ bookingCode: booking.code, status: 'cancelled', refundStatus: 'none' });
    expect(await statuses()).toEqual(['available', 'available']);
    expect(await jobs()).toEqual([]);
    const row = await bookingRow(booking);
    expect(row.cancelled_at.toISOString()).toBe(START);

    clock = later(START, MINUTE);
    const again = await guest('cancel', booking);
    expect([again.status, again.body]).toEqual([200, first.body]);
    expect(await bookingRow(booking)).toEqual(row);
  });

  it('đơn đã thanh toán: vé thành void, xếp đúng một việc hoàn tiền, ghế bán lại được', async () => {
    const booking = await seedBooking({ status: 'confirmed', userId: ids.customer, seatKeys: ['A1', 'A2'] });
    const first = await cancelMine(booking);
    expect(expectOk(first, s.dataDto(s.cancelDto)))
      .toEqual({ bookingCode: booking.code, status: 'cancelled', refundStatus: 'pending' });
    expect(await ticketStatuses(booking)).toEqual(['void', 'void']);
    expect(await activeClaims(booking)).toEqual([]);
    const again = await cancelMine(booking);
    expect([again.status, again.body]).toEqual([200, first.body]);
    expect(await jobs()).toEqual([{ booking_id: booking.id, kind: 'refund' }]);

    // Người khác mua lại chính các ghế đó; hủy lại đơn cũ không được nhả ghế của họ.
    const next = await seedBooking({ status: 'confirmed', seatKeys: ['A1', 'A2'] });
    expect((await cancelMine(booking)).status).toBe(200);
    expect(await activeClaims(next)).toHaveLength(2);
  });

  it('hủy lại sau khi đã hoàn tiền không đưa refundStatus về pending', async () => {
    const booking = await seedBooking({ status: 'cancelled', paidAt: START, refundStatus: 'refunded' });
    const res = await guest('cancel', booking);
    expect(res.body.data).toEqual({ bookingCode: booking.code, status: 'cancelled', refundStatus: 'refunded' });
    expect(await jobs()).toEqual([]);
  });

  it.each(['payment_failed', 'expired'])('đơn %s không hủy được', async (status) => {
    const booking = await seedBooking({ status });
    const before = await bookingRow(booking);
    expectError(await guest('cancel', booking), 409, 'CANCELLATION_NOT_ALLOWED');
    expect(await bookingRow(booking)).toEqual(before);
  });

  it('đơn chờ thanh toán đúng lúc quá hạn không hủy được', async () => {
    const booking = await seedBooking();
    clock = later(START, 10 * MINUTE);
    expectError(await guest('cancel', booking), 409, 'CANCELLATION_NOT_ALLOWED');
    expect((await bookingRow(booking)).status).toBe('pending_payment');
  });

  it('đơn đã xác nhận: còn đúng 60 phút thì hủy được, ít hơn 1 ms thì không', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = later(BOUNDARY, 1);
    expectError(await guest('cancel', booking), 409, 'CANCELLATION_NOT_ALLOWED');
    expect(await ticketStatuses(booking)).toEqual(['issued']);
    expect(await activeClaims(booking)).toHaveLength(1);
    expect(await jobs()).toEqual([]);
    clock = BOUNDARY;
    expect((await guest('cancel', booking)).status).toBe(200);
  });

  it('chỉ cần một vé đã soát là không hủy được', async () => {
    const booking = await seedBooking({ status: 'confirmed', seatKeys: ['A1', 'A2'], checkedIn: ['A2'] });
    expectError(await guest('cancel', booking), 409, 'CANCELLATION_NOT_ALLOWED');
    expect((await ticketStatuses(booking)).sort()).toEqual(['checked_in', 'issued']);
    expect(await jobs()).toEqual([]);
  });

  it('hủy bằng mã: sai mã, sai email và đơn của tài khoản nhận cùng một lỗi 404', async () => {
    const booking = await seedBooking();
    const owned = await seedBooking({ userId: ids.customer, seatKeys: ['A2'] });
    const responses = [
      await guest('cancel', booking, { bookingCode: randomCode() }),
      await guest('cancel', booking, { email: 'khac@example.com' }),
      await guest('cancel', owned),
    ];
    for (const res of responses) {
      expectError(res, 404, 'NOT_FOUND');
      expect(res.text).toBe(responses[0].text);
    }
    expect((await bookingRow(booking)).status).toBe('pending_payment');
    expect((await bookingRow(owned)).status).toBe('pending_payment');
  });

  it('hai lượt hủy đồng thời cùng thành công, chỉ một việc hoàn tiền', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    const [first, second] = await queued(booking, [() => guest('cancel', booking), () => guest('cancel', booking)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await jobs()).toHaveLength(1);
  });

  it('đọc giờ sau khi chờ khóa: vừa qua mốc 60 phút thì từ chối', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = BOUNDARY;
    const [res] = await queued(booking, [() => guest('cancel', booking)], () => { clock = later(BOUNDARY, 1); });
    expectError(res, 409, 'CANCELLATION_NOT_ALLOWED');
  });
});

describe('D7 soát vé', () => {
  it('soát từng vé một lần, ghi người soát; quét lại nhận 409', async () => {
    const booking = await seedBooking({ status: 'confirmed', seatKeys: ['A1', 'A2'] });
    clock = BOUNDARY;
    const data = expectOk(await checkIn(booking.qr.A2), s.dataDto(s.checkInDto));
    expect(data).toMatchObject({ seatLabel: 'A2', status: 'checked_in', checkedInAt: BOUNDARY });
    expect(await db('tickets').where({ booking_id: booking.id, status: 'checked_in' }).select('id', 'checked_in_by'))
      .toEqual([{ id: data.ticketId, checked_in_by: ids.staff }]);

    clock = SHOW_STARTS;
    expectError(await checkIn(booking.qr.A2), 409, 'TICKET_ALREADY_CHECKED_IN');
    expect((await db('tickets').where({ id: data.ticketId }).first()).checked_in_at.toISOString()).toBe(BOUNDARY);
    expect(expectOk(await checkIn(booking.qr.A1), s.dataDto(s.checkInDto)).seatLabel).toBe('A1');
  });

  it.each([
    ['trước giờ mở 1 ms', later(BOUNDARY, -1), 409],
    ['đúng lúc mở', BOUNDARY, 200],
    ['1 ms trước khi hết phim', later(SHOW_ENDS, -1), 200],
    ['đúng lúc hết phim', SHOW_ENDS, 409],
  ])('cửa sổ soát vé: %s', async (_name, at, status) => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = at;
    const res = await checkIn(booking.qr.A1);
    if (status === 200) expectOk(res, s.dataDto(s.checkInDto));
    else expectError(res, 409, 'TICKET_NOT_VALID');
    expect(await ticketStatuses(booking)).toEqual([status === 200 ? 'checked_in' : 'issued']);
  });

  it('vé đã hủy hoặc đơn không còn confirmed nhận TICKET_NOT_VALID', async () => {
    clock = BOUNDARY;
    const cancelled = await seedBooking({ status: 'cancelled', paidAt: START, refundStatus: 'pending' });
    expectError(await checkIn(cancelled.qr.A1), 409, 'TICKET_NOT_VALID');
    const inconsistent = await seedBooking({ status: 'confirmed', seatKeys: ['A2'] });
    await db('bookings').where({ id: inconsistent.id }).update({ status: 'expired' });
    expectError(await checkIn(inconsistent.qr.A2), 409, 'TICKET_NOT_VALID');
  });

  it('mã lạ, vé của suất khác và suất ngoài phạm vi đều 404', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    const other = await seedBooking({ status: 'confirmed', showtimeId: ids.otherShow, seatKeys: ['other'] });
    clock = BOUNDARY;
    expectError(await checkIn(randomBytes(32).toString('base64url')), 404, 'NOT_FOUND');
    expectError(await checkIn(booking.qr.A1, { showtimeId: ids.show2 }), 404, 'NOT_FOUND');
    expectError(await checkIn(other.qr.other), 404, 'NOT_FOUND');
    expectError(await checkIn(other.qr.other, { showtimeId: ids.otherShow }), 404, 'NOT_FOUND');
    expectError(await checkIn(booking.qr.A1, { showtimeId: randomUUID(), as: 'admin' }), 404, 'NOT_FOUND');
    expect(await ticketStatuses(booking)).toEqual(['issued']);
    expect(await ticketStatuses(other)).toEqual(['issued']);
  });

  it('hai máy quét cùng một vé: đúng một lượt thành công', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = BOUNDARY;
    const [first, second] = await queued(booking, [
      () => checkIn(booking.qr.A1), () => checkIn(booking.qr.A1, { as: 'manager' }),
    ]);
    expectOk(first, s.dataDto(s.checkInDto));
    expectError(second, 409, 'TICKET_ALREADY_CHECKED_IN');
    expect((await db('tickets').where({ booking_id: booking.id }).first()).checked_in_by).toBe(ids.staff);
  });

  // Đúng mốc 60 phút là lúc duy nhất cả hủy và soát vé đều được phép.
  it('hủy tới trước, soát vé tới sau: vé bị từ chối', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = BOUNDARY;
    const [cancelled, checked] = await queued(booking, [() => guest('cancel', booking), () => checkIn(booking.qr.A1)]);
    expect(cancelled.status).toBe(200);
    expectError(checked, 409, 'TICKET_NOT_VALID');
    expect(await ticketStatuses(booking)).toEqual(['void']);
  });
  it('soát vé tới trước, hủy tới sau: đơn không hủy được', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = BOUNDARY;
    const [checked, cancelled] = await queued(booking, [() => checkIn(booking.qr.A1), () => guest('cancel', booking)]);
    expect(checked.status).toBe(200);
    expectError(cancelled, 409, 'CANCELLATION_NOT_ALLOWED');
    expect((await bookingRow(booking)).status).toBe('confirmed');
    expect(await ticketStatuses(booking)).toEqual(['checked_in']);
    expect(await activeClaims(booking)).toHaveLength(1);
    expect(await jobs()).toEqual([]);
  });

  it('đọc giờ sau khi chờ khóa: phim vừa hết thì từ chối', async () => {
    const booking = await seedBooking({ status: 'confirmed' });
    clock = later(SHOW_ENDS, -1);
    const [res] = await queued(booking, [() => checkIn(booking.qr.A1)], () => { clock = SHOW_ENDS; });
    expectError(res, 409, 'TICKET_NOT_VALID');
  });
});

describe('D7 phạm vi rạp và vai trò', () => {
  const roles = ['customer', 'staff', 'manager', 'admin', 'otherStaff', 'otherManager'];

  it('ma trận quyền với JWT ký thật', async () => {
    const mine = await seedBooking({ status: 'confirmed', userId: ids.customer });
    clock = BOUNDARY;
    const show = `/admin/showtimes/${ids.show}`;
    // Mã QR lạ: 404 nghĩa là đã qua kiểm tra quyền, nhưng cũng là kết quả khi suất ngoài phạm vi.
    const body = { qrToken: 'a'.repeat(43) };
    const matrix = [
      ['get', '/me/bookings', undefined, [200, 403, 403, 403, 403, 403]],
      ['get', `/me/bookings/${mine.id}`, undefined, [200, 403, 403, 403, 403, 403]],
      ['get', '/admin/bookings', undefined, [403, 403, 200, 200, 403, 200]],
      ['get', '/admin/check-in/showtimes', undefined, [403, 200, 200, 200, 200, 200]],
      ['get', `${show}/attendees`, undefined, [403, 200, 200, 200, 404, 404]],
      ['post', `${show}/check-ins`, body, [403, 404, 404, 404, 404, 404]],
      ['post', `/me/bookings/${mine.id}/cancel`, {}, [200, 403, 403, 403, 403, 403]],
    ];
    for (const [method, path, payload, expected] of matrix) {
      const statuses = [];
      // Chạy ngược để lượt hủy của customer (thay đổi dữ liệu) nằm cuối.
      for (const as of roles.toReversed()) statuses.unshift((await call(method, path, { as, body: payload })).status);
      expect([path, statuses]).toEqual([path, expected]);
      expect((await call(method, path, { body: payload })).status).toBe(401);
    }
  });

  it.each([['staff', 200], ['manager', 200], ['admin', 200], ['otherStaff', 404], ['otherManager', 404], ['customer', 403]])(
    '%s soát vé thật của rạp A nhận %i', async (as, status) => {
      const booking = await seedBooking({ status: 'confirmed' });
      clock = BOUNDARY;
      expect((await checkIn(booking.qr.A1, { as })).status).toBe(status);
      expect(await ticketStatuses(booking)).toEqual([status === 200 ? 'checked_in' : 'issued']);
    });

  it('từ chối token sai chữ ký và token staff chưa gán rạp', async () => {
    const badSignature = await signAccessToken({ id: ids.admin, role: 'admin' },
      { ...jwtConfig, JWT_ACCESS_SECRET: 'another-secret-that-is-at-least-32-bytes' });
    await request(app).get('/api/admin/bookings').set('Authorization', `Bearer ${badSignature}`).expect(401);
    await request(app).get('/api/me/bookings').set('Authorization', `Bearer ${badSignature}`).expect(401);
    const noCinema = await signAccessToken({ id: ids.staff, role: 'staff' }, jwtConfig);
    await request(app).get('/api/admin/check-in/showtimes').set('Authorization', `Bearer ${noCinema}`).expect(403);
  });

  it('danh sách đơn: manager chỉ thấy rạp mình, admin thấy tất cả và lọc được', async () => {
    const pending = await seedBooking({ createdAt: later(START, 1) });
    const confirmed = await seedBooking({ status: 'confirmed', showtimeId: ids.show2, userId: ids.customer, createdAt: later(START, 2) });
    const other = await seedBooking({ status: 'confirmed', showtimeId: ids.otherShow, seatKeys: ['other'], createdAt: later(START, 3) });
    const list = async (as, query = '') => {
      const res = await call('get', `/admin/bookings${query}`, { as });
      expectOk(res, s.listDto(s.adminBookingDto));
      expect(res.body.pagination.total).toBe(res.body.data.length);
      return codes(res);
    };
    expect(await list('admin')).toEqual([other.code, confirmed.code, pending.code]);
    expect(await list('admin', '?sort=createdAt:asc')).toEqual([pending.code, confirmed.code, other.code]);
    expect(await list('admin', `?cinemaId=${ids.otherCinema}`)).toEqual([other.code]);
    expect(await list('admin', `?showtimeId=${ids.show2}`)).toEqual([confirmed.code]);
    expect(await list('admin', '?status=confirmed')).toEqual([other.code, confirmed.code]);
    expect(await list('manager')).toEqual([confirmed.code, pending.code]);
    expect(await list('manager', `?cinemaId=${ids.cinema}&status=pending_payment`)).toEqual([pending.code]);
    expect(await list('manager', `?showtimeId=${ids.otherShow}`)).toEqual([]);
    expect(await list('otherManager')).toEqual([other.code]);
    expectError(await call('get', `/admin/bookings?cinemaId=${ids.otherCinema}`, { as: 'manager' }), 404, 'NOT_FOUND');

    clock = later(START, 10 * MINUTE);
    expect(await list('manager', '?status=pending_payment')).toEqual([]);
    expect(await list('manager', '?status=expired')).toEqual([pending.code]);
    const [item] = (await call('get', '/admin/bookings?status=expired', { as: 'manager' })).body.data;
    expect(item).toMatchObject({ status: 'expired', contact: { fullName: 'Nguyễn Văn A', email: EMAIL } });
  });

  it('suất đang mở soát vé: đúng khoảng giờ, đúng rạp, bỏ draft, sắp theo giờ chiếu', async () => {
    const list = async (as) => {
      const res = await call('get', '/admin/check-in/showtimes', { as });
      return expectOk(res, s.dataDto(s.showtimeDto.array())).map((item) => item.id);
    };
    clock = later(BOUNDARY, -1);
    expect(await list('admin')).toEqual([]);
    clock = BOUNDARY;
    expect(await list('staff')).toEqual([ids.show]);
    expect(await list('manager')).toEqual([ids.show]);
    expect(await list('otherStaff')).toEqual([ids.otherShow]);
    expect(await list('admin')).toEqual([ids.show, ids.otherShow].sort());
    clock = later(SHOW_ENDS, -1);
    await db('showtimes').where({ id: ids.show }).update({ status: 'started' });
    expect(await list('staff')).toEqual([ids.show]);
    // Lúc này suất draft 15:00 đã nằm trong khoảng 60 phút nhưng không được liệt kê.
    clock = SHOW_ENDS;
    expect(await list('admin')).toEqual([]);

    await db('showtimes').where({ id: ids.show2 }).update({ starts_at: later(SHOW_ENDS, 30 * MINUTE) });
    await db('showtimes').where({ id: ids.otherShow }).update({ ends_at: later(SHOW_ENDS, 30 * MINUTE) });
    expect(await list('admin')).toEqual([ids.otherShow, ids.show2]);
  });
});

describe('D7 danh sách khách', () => {
  const attendees = (query = '', as = 'staff') => call('get', `/admin/showtimes/${ids.show}/attendees${query}`, { as });

  it('sắp theo hàng rồi cột ghế, ẩn vé đã hủy và suất khác, lọc và phân trang được', async () => {
    await seedBooking({ status: 'cancelled', paidAt: START, seatKeys: ['A2'], name: 'Người đã hủy' });
    await seedBooking({ status: 'confirmed', seatKeys: ['B1', 'A2'], name: 'Khách Một', checkedIn: ['A2'] });
    await seedBooking({ status: 'confirmed', seatKeys: ['A10', 'A1'], name: 'Khách Hai' });
    await seedBooking({ status: 'confirmed', showtimeId: ids.show2, name: 'Khách suất khác' });

    const res = await attendees();
    const data = expectOk(res, s.listDto(s.attendeeDto));
    expect(data.map((item) => [item.seatLabel, item.guestName, item.status, item.checkedInAt])).toEqual([
      ['A1', 'Khách Hai', 'issued', null], ['A2', 'Khách Một', 'checked_in', START],
      ['A10', 'Khách Hai', 'issued', null], ['B1', 'Khách Một', 'issued', null],
    ]);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 4, totalPages: 1 });
    expect(res.text).not.toContain(EMAIL);

    const labels = async (query) => (await attendees(query)).body.data.map((item) => item.seatLabel);
    expect(await labels('?page=1&pageSize=3')).toEqual(['A1', 'A2', 'A10']);
    expect(await labels('?page=2&pageSize=3')).toEqual(['B1']);
    expect(await labels('?status=checked_in')).toEqual(['A2']);
    expect(await labels('?status=issued')).toEqual(['A1', 'A10', 'B1']);
  });

  it('đơn chưa thanh toán chưa có trong danh sách; suất không tồn tại trả 404', async () => {
    await seedBooking();
    expect((await attendees()).body.data).toEqual([]);
    expectError(await call('get', `/admin/showtimes/${randomUUID()}/attendees`, { as: 'admin' }), 404, 'NOT_FOUND');
  });
});
