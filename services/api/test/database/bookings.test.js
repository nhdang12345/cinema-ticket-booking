import { createHash, randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { createBookingJobs } from '../../src/modules/bookings/jobs.js';
import { createTicketToken } from '../../src/modules/bookings/model.js';
import { createBookingRouter } from '../../src/modules/bookings/router.js';
import { bookingCode, bookingDetailDto, dataDto, paymentSessionDto } from '../../src/modules/bookings/schemas.js';
import { createBookingService } from '../../src/modules/bookings/service.js';
import { createHoldService } from '../../src/modules/holds/service.js';
import { createPaymentEventService } from '../../src/modules/payments/service.js';

const schema = `tv3_d6_${randomUUID().replaceAll('-', '')}`;
const secret = 'd6-integration-test-secret-at-least-32-bytes';
const jwtConfig = {
  JWT_ACCESS_SECRET: secret, JWT_ISSUER: 'cinema-api-test', JWT_AUDIENCE: 'cinema-web-test',
  JWT_ACCESS_TTL_SECONDS: 900,
};
const START = '2030-01-10T10:00:00.000Z';
const DEADLINE = '2030-01-10T10:10:00.000Z';
const SHOW_STARTS = '2030-01-10T12:00:00.000Z';
const MINUTE = 60_000;
const contact = { fullName: 'Khách A', email: 'khach@example.com' };
let adminDb;
let db;
let created = false;
let ids;
let seats;
let users;
let clock;
let holds;
let events;
let logger;
let paymentClient;
let app;
const now = () => new Date(clock);

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv3_d6_[a-f0-9]{32}$/.test(schema)) {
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
    pool: { ...config.pool, min: 0, max: 14 }, migrations: { ...config.migrations, schemaName: schema } });
  await db.migrate.latest();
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
  ids = Object.fromEntries(['cinema', 'room', 'movie', 'show', 'popcorn', 'drink', 'inactive']
    .map((key) => [key, randomUUID()]));
  // Ghế rời nhau nên không vướng quy tắc ghế lẻ: 0–5 thường, 6 vip, 7 đôi.
  seats = Array.from({ length: 8 }, () => randomUUID());
  users = [randomUUID(), randomUUID()];
  clock = START;
  logger = { warn: vi.fn() };
  paymentClient = { createSession: vi.fn(async ({ expiresAt }) => {
    const paymentId = randomUUID();
    return { paymentId, checkoutUrl: `https://payment.example.com/${paymentId}`, expiresAt };
  }) };
  holds = createHoldService(db, { tokenSecret: secret, now });
  events = createPaymentEventService(db, { ticketSecret: secret, now, logger });
  app = createApp({ routes: [['/api', createBookingRouter({
    db, authenticate: createAuthenticate(jwtConfig), paymentClient, now,
  })]] });
  await db.transaction(async (trx) => {
    for (const table of ['booking_jobs', 'tickets', 'booking_combos', 'booking_seats', 'bookings',
      'payment_webhook_events', 'seat_hold_seats', 'seat_holds', 'showtime_prices', 'showtimes', 'seats',
      'room_formats', 'combos', 'users', 'rooms', 'movies', 'cinemas']) await trx(table).del();
    await trx('cinemas').insert({ id: ids.cinema, name: 'Rạp A', city: 'City', address: 'Address' });
    await trx('rooms').insert({ id: ids.room, cinema_id: ids.cinema, name: 'Phòng 1' });
    await trx('room_formats').insert({ room_id: ids.room, format: '2D' });
    await trx('movies').insert({ id: ids.movie, title: 'Phim A', synopsis: 'Synopsis', duration_minutes: 120,
      release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' });
    await trx('seats').insert(seats.map((id, index) => ({
      id, room_id: ids.room, label: `A${index + 1}`, row_index: 0, column_index: index * 2,
      seat_type: { 6: 'vip', 7: 'double' }[index] ?? 'standard',
    })));
    await trx('showtimes').insert({ id: ids.show, movie_id: ids.movie, room_id: ids.room, format: '2D',
      starts_at: SHOW_STARTS, ends_at: later(SHOW_STARTS, 120), status: 'on_sale' });
    await trx('showtime_prices').insert(Object.entries({ standard: 80000, vip: 100000, double: 180000 })
      .map(([seat_type, amount]) => ({ showtime_id: ids.show, seat_type, amount })));
    await trx('combos').insert([['popcorn', 50000, true], ['drink', 30000, true], ['inactive', 1000, false]]
      .map(([key, price, is_active]) => ({
        id: ids[key], name: `Combo ${key}`, description: 'Mô tả', image_url: 'https://example.com/combo.jpg',
        price, is_active,
      })));
    await trx('users').insert(users.map((id) => ({
      id, email: `${id}@example.com`, password_hash: 'x', full_name: 'Khách',
    })));
  });
});

function later(iso, minutes) { return new Date(Date.parse(iso) + minutes * MINUTE).toISOString(); }
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
function hold(seatIds, userId = null) {
  return holds.createHold({
    showtimeId: ids.show, seatIds, idempotencyKey: randomUUID(), userId, ip: '203.0.113.7',
  });
}
async function bearer(id) {
  return `Bearer ${await signAccessToken({ id, role: 'customer' }, jwtConfig)}`;
}
const bodyOf = (held, patch = {}) => ({ holdId: held.holdId, combos: [], contact, ...patch });
async function post(path, { token, key, userId, body } = {}) {
  const req = request(app).post(`/api${path}`);
  if (token) req.set('X-Hold-Token', token);
  if (key) req.set('Idempotency-Key', key);
  if (userId) req.set('Authorization', await bearer(userId));
  return req.send(body);
}
const createBooking = (held, { key = randomUUID(), userId, token = held.holdToken, ...patch } = {}) =>
  post('/bookings', { token, key, userId, body: bodyOf(held, patch) });
const paySession = (bookingId, credentials) => post(`/bookings/${bookingId}/payment-sessions`, credentials);
function expectError(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}
/** Đơn đang chờ thanh toán, đã có phiên trừ khi session = false. */
async function pendingBooking(seatIds = [seats[0], seats[1]], { userId, session = true } = {}) {
  const held = await hold(seatIds, userId ?? null);
  const { body: { data } } = await createBooking(held, { userId });
  if (session) expect((await paySession(data.id, { token: held.holdToken, userId })).status).toBe(201);
  return { ...held, booking: data, row: () => db('bookings').where({ id: data.id }).first() };
}
async function eventFor(pending, type = 'succeeded', patch = {}) {
  const row = await pending.row();
  return {
    eventId: randomUUID(), type: `payment.${type}`, paymentId: row.payment_id ?? randomUUID(), bookingId: row.id,
    amount: row.total_amount, currency: 'VND', occurredAt: START, ...patch,
  };
}
const record = async (pending, type, patch) => events.record(await eventFor(pending, type, patch));
const claimsOf = (pending) => db('seat_hold_seats').where({ hold_id: pending.holdId }).orderBy('seat_id').pluck('is_active');
const ticketsOf = (pending) => db('tickets').where({ booking_id: pending.booking.id });
const jobKinds = (pending) => db('booking_jobs').where({ booking_id: pending.booking.id }).orderBy('kind').pluck('kind');
const eventCount = async () => (await db('payment_webhook_events')).length;
async function seatStatus(seatId) {
  return (await holds.getAvailability(ids.show)).seats.find((seat) => seat.seatId === seatId).status;
}
async function expectRefunded(pending, status) {
  expect(await pending.row()).toMatchObject({
    status, refund_status: 'pending', paid_at: expect.any(Date), confirmed_at: null,
  });
  expect(await ticketsOf(pending)).toEqual([]);
  expect(await jobKinds(pending)).toEqual(['refund']);
}
async function expectConfirmedOnce(pending) {
  expect(await pending.row()).toMatchObject({
    status: 'confirmed', refund_status: 'none', paid_at: expect.any(Date), confirmed_at: expect.any(Date),
  });
  expect((await ticketsOf(pending)).map((ticket) => ticket.seat_id).sort()).toEqual(pending.seatIds);
  expect(await jobKinds(pending)).toEqual(['ticket_email']);
}

const settled = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));
async function waitForWaiters(expected) {
  let waiting;
  for (let i = 0; i < 300; i++) {
    const { rows } = await adminDb.raw(
      "SELECT count(*)::int AS total FROM pg_stat_activity WHERE application_name = ? AND wait_event_type = 'Lock'",
      [schema],
    );
    waiting = rows[0].total;
    if (waiting >= expected) return;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error(`Chỉ ${waiting}/${expected} thao tác chờ khóa như dự kiến`);
}
// Giữ khóa để mọi thao tác chắc chắn chạy chồng nhau, rồi nhả cùng lúc.
async function whileLocked(lock, operations, beforeCommit) {
  const blocker = await db.transaction();
  let pending = [];
  try {
    await lock(blocker);
    pending = operations.map((operation) => settled(operation()));
    await waitForWaiters(operations.length);
    await beforeCommit?.(blocker);
    await blocker.commit();
    return await Promise.all(pending);
  } finally {
    if (!blocker.isCompleted()) await blocker.rollback();
    await Promise.all(pending);
  }
}
const lockRow = (table, id) => (trx) => trx(table).where({ id }).forUpdate();

describe('D6 tạo đơn', () => {
  it('chốt giá ghế, combo và chuyển lượt giữ, giữ nguyên hạn', async () => {
    const held = await hold([seats[0], seats[6], seats[7]]);
    const res = await createBooking(held, {
      combos: [{ comboId: ids.popcorn, quantity: 2 }, { comboId: ids.drink, quantity: 1 }],
      contact: { fullName: ' Khách A ', email: 'KHACH@Example.com', phone: '0900000000' },
    });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const { data } = dataDto(bookingDetailDto).parse(res.body);
    expect(data).toMatchObject({
      status: 'pending_payment', refundStatus: 'none', createdAt: START, paymentExpiresAt: DEADLINE,
      seatTotal: 360000, comboTotal: 130000, totalAmount: 490000, canCancel: true, tickets: [],
      contact: { ...contact, phone: '0900000000' },
      showtime: { id: ids.show, movieTitle: 'Phim A', startsAt: SHOW_STARTS },
    });
    expect(data.seats.map((seat) => [seat.label, seat.unitPrice])).toEqual([['A1', 80000], ['A7', 100000], ['A8', 180000]]);
    expect(bookingCode.safeParse(data.bookingCode).success).toBe(true);
    const row = await db('seat_holds').where({ id: held.holdId }).first();
    expect(row.status).toBe('converted');
    expect(row.expires_at.toISOString()).toBe(DEADLINE);
    expect(await seatStatus(seats[0])).toBe('held');
  });

  it('giá đã chốt không đổi khi rạp sửa combo và giá suất', async () => {
    const held = await hold([seats[0]]);
    const key = randomUUID();
    const combos = [{ comboId: ids.popcorn, quantity: 1 }];
    const first = await createBooking(held, { key, combos });
    await db('combos').where({ id: ids.popcorn }).update({ name: 'Tên mới', price: 999000, is_active: false });
    await db('showtime_prices').where({ showtime_id: ids.show }).update({ amount: 999000 });
    const again = await createBooking(held, { key, combos });
    expect(again.status).toBe(201);
    expect(again.body).toEqual(first.body);
    expect(again.body.data).toMatchObject({ totalAmount: 130000, combos: [{ name: 'Combo popcorn', unitPrice: 50000 }] });
  });

  it('gửi lại cùng key: cùng đơn; khác nội dung hoặc khác key: 409', async () => {
    const held = await hold([seats[0]]);
    const key = randomUUID();
    const combos = [{ comboId: ids.popcorn, quantity: 1 }, { comboId: ids.drink, quantity: 2 }];
    const first = await createBooking(held, { key, combos });
    // Thứ tự combo không đổi ý nghĩa của yêu cầu.
    const again = await createBooking(held, { key: key.toUpperCase(), combos: combos.toReversed() });
    expect(again.body).toEqual(first.body);
    expectError(await createBooking(held, { key }), 409, 'IDEMPOTENCY_CONFLICT');
    expectError(await createBooking(held, { combos }), 409, 'INVALID_HOLD_STATE');
    expect(await db('bookings')).toHaveLength(1);

    // Gửi lại vẫn được khi đơn quá hạn và suất đã chiếu.
    clock = SHOW_STARTS;
    const late = await createBooking(held, { key, combos });
    expect(late.status).toBe(201);
    expect(late.body.data).toMatchObject({ id: first.body.data.id, status: 'expired', canCancel: false });
  });

  it('nhiều request đồng thời cùng key chỉ tạo một đơn', async () => {
    const held = await hold([seats[0], seats[1]]);
    const key = randomUUID();
    const results = await whileLocked(lockRow('seat_holds', held.holdId),
      Array.from({ length: 5 }, () => () => createBooking(held, { key })));
    expect(results.map(({ value }) => value.status)).toEqual(Array(5).fill(201));
    expect(new Set(results.map(({ value }) => value.body.data.id)).size).toBe(1);
    expect(await db('bookings')).toHaveLength(1);
    expect(await db('booking_seats')).toHaveLength(2);
  });

  it('hai key khác nhau đồng thời trên một lượt giữ: một đơn, một lỗi', async () => {
    const held = await hold([seats[0]]);
    const results = await whileLocked(lockRow('seat_holds', held.holdId),
      [() => createBooking(held), () => createBooking(held)]);
    expect(results.map(({ value }) => value.status).sort()).toEqual([201, 409]);
    expect(await db('bookings')).toHaveLength(1);
  });

  it('từ chối lượt giữ đã nhả, đã hết hạn, sai token hoặc sai chủ', async () => {
    const released = await hold([seats[0]]);
    await holds.releaseHold({ holdId: released.holdId, holdToken: released.holdToken });
    expectError(await createBooking(released), 409, 'INVALID_HOLD_STATE');

    const guest = await hold([seats[1]]);
    expectError(await createBooking(guest, { token: 'x'.repeat(43) }), 404, 'NOT_FOUND');
    expectError(await createBooking({ ...guest, holdId: randomUUID() }), 404, 'NOT_FOUND');

    const owned = await hold([seats[2]], users[0]);
    expectError(await createBooking(owned), 404, 'NOT_FOUND');
    expectError(await createBooking(owned, { userId: users[1] }), 404, 'NOT_FOUND');
    expect((await createBooking(owned, { userId: users[0] })).status).toBe(201);

    clock = DEADLINE;
    expectError(await createBooking(guest), 409, 'HOLD_EXPIRED');
    expect(await db('bookings')).toHaveLength(1);
  });

  it('đọc lại giờ sau khi chờ khóa: lượt giữ vừa hết hạn', async () => {
    const held = await hold([seats[0]]);
    const [{ value }] = await whileLocked(lockRow('seat_holds', held.holdId),
      [() => createBooking(held)], () => { clock = DEADLINE; });
    expectError(value, 409, 'HOLD_EXPIRED');
    expect(await db('bookings')).toEqual([]);
  });

  it('combo không có hoặc ngừng bán, suất ngừng bán và tài khoản khóa: không ghi gì', async () => {
    const held = await hold([seats[0]]);
    for (const comboId of [randomUUID(), ids.inactive]) {
      expectError(await createBooking(held, { combos: [{ comboId, quantity: 1 }] }), 404, 'NOT_FOUND');
    }
    const owned = await hold([seats[1]], users[0]);
    await db('users').where({ id: users[0] }).update({ locked_at: START });
    expectError(await createBooking(owned, { userId: users[0] }), 401, 'UNAUTHORIZED');
    await db('showtimes').where({ id: ids.show }).update({ status: 'started' });
    expectError(await createBooking(held), 409, 'SHOWTIME_NOT_BOOKABLE');
    expect(await db('bookings')).toEqual([]);
    expect(await db('seat_holds').pluck('status')).toEqual(['active', 'active']);
  });

  it('mã đặt chỗ trùng thì tạo mã khác', async () => {
    const codes = ['AAAAAAAAAA', 'AAAAAAAAAA', 'BBBBBBBBBB'];
    const service = createBookingService(db, { paymentClient, now, newCode: () => codes.shift() });
    const create = async (seatId) => {
      const held = await hold([seatId]);
      return service.createBooking({ body: bodyOf(held), holdToken: held.holdToken, idempotencyKey: randomUUID() });
    };
    expect((await create(seats[0])).bookingCode).toBe('AAAAAAAAAA');
    expect((await create(seats[1])).bookingCode).toBe('BBBBBBBBBB');
  });
});

describe('D6 phiên thanh toán', () => {
  it('gọi lại nhận cùng một phiên, chỉ gọi Payment một lần', async () => {
    const pending = await pendingBooking([seats[0]], { session: false });
    const first = await paySession(pending.booking.id, { token: pending.holdToken });
    expect(first.status).toBe(201);
    expect(dataDto(paymentSessionDto).parse(first.body).data.expiresAt).toBe(DEADLINE);
    expect((await paySession(pending.booking.id, { token: pending.holdToken, body: {} })).body).toEqual(first.body);
    expect(paymentClient.createSession).toHaveBeenCalledExactlyOnceWith({
      bookingId: pending.booking.id, amount: 80000, expiresAt: DEADLINE,
    });
    expect((await pending.row()).payment_id).toBe(first.body.data.paymentId);
  });

  it('chỉ chủ đơn mở được phiên', async () => {
    const guest = await pendingBooking([seats[0]], { session: false });
    const owned = await pendingBooking([seats[1]], { userId: users[0], session: false });
    expectError(await paySession(guest.booking.id, { token: owned.holdToken }), 404, 'NOT_FOUND');
    expectError(await paySession(guest.booking.id, { userId: users[0] }), 404, 'NOT_FOUND');
    expectError(await paySession(owned.booking.id, { token: owned.holdToken }), 404, 'NOT_FOUND');
    expectError(await paySession(owned.booking.id, { userId: users[1] }), 404, 'NOT_FOUND');
    expectError(await paySession(randomUUID(), { userId: users[0] }), 404, 'NOT_FOUND');
    expect(paymentClient.createSession).not.toHaveBeenCalled();
    expect((await paySession(owned.booking.id, { userId: users[0] })).status).toBe(201);
  });

  it('Payment lỗi thì trả 503 và thử lại được', async () => {
    const pending = await pendingBooking([seats[0]], { session: false });
    paymentClient.createSession.mockRejectedValueOnce(new Error('timeout'));
    expectError(await paySession(pending.booking.id, { token: pending.holdToken }), 503, 'SERVICE_UNAVAILABLE');
    expect((await pending.row()).payment_id).toBeNull();
    expect((await paySession(pending.booking.id, { token: pending.holdToken })).status).toBe(201);
  });

  it('đơn quá hạn hoặc đã đóng thì trả 409', async () => {
    const closed = await pendingBooking([seats[0]]);
    await record(closed, 'failed');
    expectError(await paySession(closed.booking.id, { token: closed.holdToken }), 409, 'PAYMENT_WINDOW_CLOSED');
    const late = await pendingBooking([seats[1]]);
    clock = DEADLINE;
    expectError(await paySession(late.booking.id, { token: late.holdToken }), 409, 'PAYMENT_WINDOW_CLOSED');
  });

  it('đơn hết hạn trong lúc gọi Payment: vẫn lưu phiên để khớp webhook, trả 409', async () => {
    const pending = await pendingBooking([seats[0]], { session: false });
    const paymentId = randomUUID();
    paymentClient.createSession.mockImplementationOnce(async ({ expiresAt }) => {
      clock = DEADLINE;
      return { paymentId, checkoutUrl: 'https://payment.example.com/late', expiresAt };
    });
    expectError(await paySession(pending.booking.id, { token: pending.holdToken }), 409, 'PAYMENT_WINDOW_CLOSED');
    expect((await pending.row()).payment_id).toBe(paymentId);
  });
});

describe('D6 webhook thanh toán', () => {
  it('thành công đúng hạn: xác nhận, bán hẳn ghế, mỗi ghế một vé', async () => {
    const pending = await pendingBooking();
    clock = later(DEADLINE, -1);
    await record(pending);
    await expectConfirmedOnce(pending);
    const held = await db('seat_holds').where({ id: pending.holdId }).first();
    expect(held).toMatchObject({ status: 'converted', expires_at: null });
    const tokenFor = createTicketToken(secret);
    for (const ticket of await ticketsOf(pending)) expect(ticket.qr_token_hash).toBe(sha256(tokenFor(ticket.id)));
    clock = later(DEADLINE, 60);
    expect(await seatStatus(seats[0])).toBe('booked');
  });

  it('nhận lặp, nhận đồng thời và sự kiện khác mã: vẫn chỉ một bộ vé', async () => {
    const pending = await pendingBooking();
    const event = await eventFor(pending);
    const others = [await eventFor(pending), await eventFor(pending)];
    const results = await whileLocked(lockRow('bookings', pending.booking.id),
      [event, event, event, ...others].map((item) => () => events.record(item)));
    expect(results).toEqual(Array(5).fill({ value: undefined }));
    await events.record(event);
    await record(pending, 'failed');
    await record(pending, 'expired');
    await expectConfirmedOnce(pending);
    expect(await claimsOf(pending)).toEqual([true, true]);
    await expect(events.record({ ...event, amount: 1 })).rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });
  });

  it.each([['failed', 'payment_failed'], ['expired', 'expired']])('%s khi đang chờ: đơn %s và nhả ghế', async (type, status) => {
    const pending = await pendingBooking();
    await record(pending, type);
    expect(await pending.row()).toMatchObject({ status, refund_status: 'none', paid_at: null });
    expect(await claimsOf(pending)).toEqual([false, false]);
    expect(await seatStatus(seats[0])).toBe('available');
    expect(await jobKinds(pending)).toEqual([]);
  });

  it.each(['payment_failed', 'expired', 'cancelled'])('tiền về khi đơn đã %s: hoàn tiền một lần, không cấp lại ghế', async (status) => {
    const pending = await pendingBooking();
    await record(pending, 'failed');
    await db('bookings').where({ id: pending.booking.id }).update({ status });
    await record(pending);
    await expectRefunded(pending, status);
    expect(await claimsOf(pending)).toEqual([false, false]);
    // Đã hoàn xong mà nhận thêm sự kiện thành công thì không hoàn lại lần nữa.
    await db('bookings').where({ id: pending.booking.id }).update({ refund_status: 'refunded' });
    await record(pending);
    expect(await pending.row()).toMatchObject({ status, refund_status: 'refunded' });
  });

  it('đơn đã xác nhận rồi hủy: sự kiện thành công đến lại không đổi gì', async () => {
    const pending = await pendingBooking();
    await record(pending);
    await db('bookings').where({ id: pending.booking.id }).update({ status: 'cancelled', refund_status: 'refunded' });
    await record(pending);
    expect(await pending.row()).toMatchObject({ status: 'cancelled', refund_status: 'refunded' });
    expect(await jobKinds(pending)).toEqual(['ticket_email']);
  });

  it('tiền về đúng lúc hết hạn: đơn expired, nhả ghế và hoàn tiền', async () => {
    const pending = await pendingBooking();
    clock = DEADLINE;
    await record(pending);
    await expectRefunded(pending, 'expired');
    expect(await claimsOf(pending)).toEqual([false, false]);
  });

  it('tiền về muộn khi ghế đã thuộc khách khác: hoàn tiền, không đụng tới khách mới', async () => {
    const pending = await pendingBooking();
    clock = DEADLINE;
    const next = await pendingBooking([seats[0], seats[1]]);
    await record(pending);
    await expectRefunded(pending, 'expired');
    expect(await claimsOf(next)).toEqual([true, true]);
    expect(await next.row()).toMatchObject({ status: 'pending_payment', paid_at: null });
    await record(next);
    await expectConfirmedOnce(next);
  });

  it('chờ khóa đơn qua hạn thanh toán thì không xác nhận', async () => {
    const pending = await pendingBooking();
    const event = await eventFor(pending);
    const [result] = await whileLocked(lockRow('bookings', pending.booking.id),
      [() => events.record(event)], () => { clock = DEADLINE; });
    expect(result.error).toBeUndefined();
    await expectRefunded(pending, 'expired');
  });

  it('mất một ghế trong lúc chờ khóa ghế thì không xác nhận', async () => {
    const pending = await pendingBooking();
    const event = await eventFor(pending);
    const claim = (trx) => trx('seat_hold_seats').where({ hold_id: pending.holdId, seat_id: seats[0] });
    const [result] = await whileLocked((trx) => claim(trx).forUpdate(),
      [() => events.record(event)], (trx) => claim(trx).update({ is_active: false }));
    expect(result.error).toBeUndefined();
    await expectRefunded(pending, 'expired');
    expect(await claimsOf(pending)).toEqual([false, false]);
  });

  it('tiền về, job hết hạn và khách khác giữ ghế chạy đồng thời lúc hết hạn: không deadlock, ghế chỉ một chủ', async () => {
    for (let round = 0; round < 5; round++) {
      clock = START;
      const pair = [seats[round], seats[round + 1]];
      const pending = await pendingBooking(pair);
      const event = await eventFor(pending);
      const jobs = createBookingJobs(db, { clients: {}, ticketSecret: secret, now });
      clock = DEADLINE;
      const results = await Promise.all([
        events.record(event), jobs.expireDue(), hold(pair, users[0]),
      ].map(settled));
      expect(results.map((result) => result.error)).toEqual([undefined, undefined, undefined]);
      await expectRefunded(pending, 'expired');
      const active = await db('seat_hold_seats').whereIn('seat_id', pair).where({ is_active: true });
      expect(active.map((row) => row.hold_id)).toEqual(Array(2).fill(results[2].value.holdId));
      await holds.releaseHold({ ...results[2].value, userId: users[0] });
    }
  });

  it('đơn chưa lưu payment_id: nhận mã phiên từ sự kiện rồi xử lý như bình thường', async () => {
    const paid = await pendingBooking([seats[0]], { session: false });
    const event = await eventFor(paid);
    await events.record(event);
    await expectConfirmedOnce(paid);
    expect((await paid.row()).payment_id).toBe(event.paymentId);
  });

  it('đơn chưa lưu payment_id và phiên hết hạn: đơn đóng, không bắt Payment gửi lại mãi', async () => {
    const pending = await pendingBooking([seats[0]], { session: false });
    const event = await eventFor(pending, 'expired');
    await events.record(event);
    expect(await pending.row()).toMatchObject({ status: 'expired', payment_id: event.paymentId, paid_at: null });
    expect(await claimsOf(pending)).toEqual([false]);
  });

  it.each([
    ['payment_id', { paymentId: randomUUID() }], ['số tiền', { amount: 1 }],
  ])('sai %s: lưu sự kiện, không đổi đơn, cảnh báo không kèm dữ liệu cá nhân', async (_name, patch) => {
    const pending = await pendingBooking();
    const before = await pending.row();
    const event = await eventFor(pending, 'succeeded', patch);
    await events.record(event);
    await events.record(event);
    expect(await pending.row()).toEqual(before);
    expect(await claimsOf(pending)).toEqual([true, true]);
    expect(await eventCount()).toBe(1);
    expect(logger.warn).toHaveBeenCalledOnce();
    const logged = JSON.stringify(logger.warn.mock.calls);
    expect(logged).not.toContain(before.booking_code);
    expect(logged).not.toContain(before.contact_email);
  });

  it('đơn không tồn tại: chỉ lưu sự kiện', async () => {
    const pending = await pendingBooking();
    await record(pending, 'succeeded', { bookingId: randomUUID() });
    expect(await eventCount()).toBe(1);
    expect(await pending.row()).toMatchObject({ status: 'pending_payment' });
  });
});

describe('D6 hàng đợi', () => {
  let sendTicketEmail;
  let refund;
  let jobs;
  const createJobs = (clockCallback = now) => createBookingJobs(db, {
    clients: { notification: { sendTicketEmail }, payment: { refund } }, ticketSecret: secret, now: clockCallback,
  });
  const jobRow = (pending) => db('booking_jobs').where({ booking_id: pending.booking.id }).first();
  beforeEach(() => {
    sendTicketEmail = vi.fn().mockResolvedValue(202);
    refund = vi.fn().mockResolvedValue(200);
    jobs = createJobs();
  });
  async function confirmed(seatIds) {
    const pending = await pendingBooking(seatIds);
    await record(pending);
    return pending;
  }
  async function needsRefund(seatIds) {
    const pending = await pendingBooking(seatIds);
    await record(pending, 'failed');
    await record(pending);
    return pending;
  }

  it('gửi email vé với token khớp hash trong CSDL, xong thì không gửi lại', async () => {
    const pending = await confirmed();
    expect(await jobs.runNext()).toEqual({
      bookingId: pending.booking.id, kind: 'ticket_email', attempts: 1, status: 202, finished: true,
    });
    const [[message]] = sendTicketEmail.mock.calls;
    expect(message).toMatchObject({
      bookingId: pending.booking.id, recipient: contact.email,
      data: {
        bookingCode: pending.booking.bookingCode,
        showtime: { movieTitle: 'Phim A', cinemaName: 'Rạp A', roomName: 'Phòng 1', startsAt: SHOW_STARTS },
      },
    });
    expect(message.data.tickets.map((ticket) => ticket.seatLabel)).toEqual(['A1', 'A2']);
    expect(message.data.tickets.map((ticket) => sha256(ticket.qrToken)).sort())
      .toEqual((await ticketsOf(pending)).map((ticket) => ticket.qr_token_hash).sort());
    clock = later(clock, 60);
    expect(await jobs.runNext()).toBeNull();
    expect(sendTicketEmail).toHaveBeenCalledOnce();
  });

  it('lỗi thì thử lại sau 15 giây, gấp đôi, tối đa 16 phút', async () => {
    const pending = await confirmed();
    sendTicketEmail.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(500);
    const waits = [];
    for (let attempt = 1; attempt <= 8; attempt++) {
      expect(await jobs.runNext()).toMatchObject({ attempts: attempt, finished: false, status: attempt === 1 ? null : 500 });
      expect(await jobs.runNext()).toBeNull();
      const { next_attempt_at: next } = await jobRow(pending);
      waits.push((next - new Date(clock)) / 1000);
      clock = next.toISOString();
    }
    expect(waits).toEqual([15, 30, 60, 120, 240, 480, 960, 960]);
    sendTicketEmail.mockResolvedValue(202);
    expect(await jobs.runNext()).toMatchObject({ finished: true });
  });

  it('process dừng sau khi gửi, trước khi ghi xong: việc tới hạn lại và gửi y hệt', async () => {
    await confirmed();
    let reads = 0;
    // Lần đọc giờ thứ hai là lúc ghi hoàn tất.
    const crashing = createJobs(() => {
      reads += 1;
      if (reads > 1) throw new Error('process dừng');
      return now();
    });
    await expect(crashing.runNext()).rejects.toThrow('process dừng');
    expect(await jobs.runNext()).toBeNull();
    clock = later(clock, 0.25);
    expect(await jobs.runNext()).toMatchObject({ attempts: 2, finished: true });
    expect(sendTicketEmail).toHaveBeenCalledTimes(2);
    expect(sendTicketEmail.mock.calls[1]).toEqual(sendTicketEmail.mock.calls[0]);
  });

  it('nhiều worker đồng thời: mỗi việc chỉ gửi một lần', async () => {
    const pendings = [await confirmed([seats[0]]), await confirmed([seats[1]]), await confirmed([seats[2]])];
    const workers = Array.from({ length: 6 }, () => createJobs());
    const results = await Promise.all(workers.map((worker) => worker.runNext()));
    while (await jobs.runNext());
    expect(results.some(Boolean)).toBe(true);
    expect(sendTicketEmail.mock.calls.map(([message]) => message.bookingId).sort())
      .toEqual(pendings.map((pending) => pending.booking.id).sort());
  });

  it('bỏ qua việc đang bị worker khác khóa', async () => {
    const pending = await confirmed();
    await db.transaction(async (trx) => {
      await trx('booking_jobs').where({ booking_id: pending.booking.id }).forUpdate();
      expect(await jobs.runNext()).toBeNull();
    });
    expect(sendTicketEmail).not.toHaveBeenCalled();
  });

  it('đơn không còn confirmed thì bỏ email', async () => {
    const pending = await confirmed();
    await db('bookings').where({ id: pending.booking.id }).update({ status: 'cancelled' });
    expect(await jobs.runNext()).toMatchObject({ kind: 'ticket_email', finished: true });
    expect(sendTicketEmail).not.toHaveBeenCalled();
    expect((await jobRow(pending)).finished_at).not.toBeNull();
  });

  it('hoàn tiền: lỗi tạm thời thì thử lại, 200 thì refunded', async () => {
    const pending = await needsRefund();
    refund.mockResolvedValueOnce(503);
    expect(await jobs.runNext()).toMatchObject({ kind: 'refund', status: 503, finished: false });
    expect((await pending.row()).refund_status).toBe('pending');
    clock = later(clock, 0.25);
    expect(await jobs.runNext()).toMatchObject({ status: 200, finished: true });
    const row = await pending.row();
    expect(row.refund_status).toBe('refunded');
    expect(refund).toHaveBeenLastCalledWith({ paymentId: row.payment_id, bookingId: row.id, reason: expect.any(String) });
  });

  it.each([404, 409])('Payment từ chối hẳn (%s): refund_status failed và không thử lại', async (status) => {
    const pending = await needsRefund();
    refund.mockResolvedValue(status);
    expect(await jobs.runNext()).toMatchObject({ status, finished: true });
    expect((await pending.row()).refund_status).toBe('failed');
    clock = later(clock, 60);
    expect(await jobs.runNext()).toBeNull();
    expect(refund).toHaveBeenCalledOnce();
  });

  it('expireDue đóng đơn quá hạn và nhả ghế, không đụng đơn khác', async () => {
    const paid = await confirmed([seats[0]]);
    const due = [await pendingBooking([seats[1], seats[2]]), await pendingBooking([seats[3]])];
    clock = later(DEADLINE, -1);
    expect(await jobs.expireDue()).toBe(0);
    const active = await pendingBooking([seats[4]]);
    clock = DEADLINE;
    expect(await jobs.expireDue()).toBe(2);
    expect(await jobs.expireDue()).toBe(0);
    for (const pending of due) {
      expect((await pending.row()).status).toBe('expired');
      expect(new Set(await claimsOf(pending))).toEqual(new Set([false]));
    }
    expect((await paid.row()).status).toBe('confirmed');
    expect((await active.row()).status).toBe('pending_payment');
    expect([...await claimsOf(paid), ...await claimsOf(active)]).toEqual([true, true]);
  });

  it('expireDue bỏ qua đơn đang được xử lý ở transaction khác', async () => {
    const pending = await pendingBooking();
    clock = DEADLINE;
    await db.transaction(async (trx) => {
      await lockRow('bookings', pending.booking.id)(trx);
      expect(await jobs.expireDue()).toBe(0);
    });
    expect(await jobs.expireDue()).toBe(1);
  });
});
