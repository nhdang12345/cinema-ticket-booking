import { createHash, randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { createHoldRouter } from '../../src/modules/holds/router.js';
import { availabilityDto, holdDto } from '../../src/modules/holds/schemas.js';
import { createHoldService } from '../../src/modules/holds/service.js';
import { createShowtimeService } from '../../src/modules/showtimes/service.js';

const schema = `tv3_d5_${randomUUID().replaceAll('-', '')}`;
const tokenSecret = 'd5-hold-token-test-secret-at-least-32-bytes';
const jwtConfig = {
  JWT_ACCESS_SECRET: 'd5-integration-test-secret-at-least-32-bytes',
  JWT_ISSUER: 'cinema-api-test',
  JWT_AUDIENCE: 'cinema-web-test',
  JWT_ACCESS_TTL_SECONDS: 900,
};
const START = '2030-01-10T10:00:00.000Z';
const SHOW_STARTS = '2030-01-10T12:00:00.000Z';
const IP = '203.0.113.7';
const MINUTE = 60_000;
let adminDb;
let db;
let created = false;
let ids;
// Hàng A: 10 ghế liền; hàng C: 12 ghế rời (có lối đi hai bên); hàng D: vip–đôi–vip.
let A;
let C;
let D;
let users;
let staff;
let clock;
let service;
let app;
const now = () => new Date(clock);

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv3_d5_[a-f0-9]{32}$/.test(schema)) {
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
  ids = Object.fromEntries(['cinema', 'room', 'otherRoom', 'movie', 'otherSeat', 'show', 'show2', 'draft', 'otherShow']
    .map((key) => [key, randomUUID()]));
  const row = (length) => Array.from({ length }, () => randomUUID());
  A = row(10);
  C = row(12);
  D = row(3);
  users = row(10);
  staff = randomUUID();
  clock = START;
  service = createHoldService(db, { tokenSecret, now });
  app = createHoldApp();
  await db.transaction(async (trx) => {
    for (const table of ['seat_hold_seats', 'seat_holds', 'showtime_prices', 'showtimes', 'seats', 'room_formats',
      'price_rules', 'users', 'rooms', 'movies', 'cinemas']) await trx(table).del();
    await trx('cinemas').insert({ id: ids.cinema, name: 'Cinema A', city: 'City', address: 'Address A' });
    await trx('rooms').insert([
      { id: ids.room, cinema_id: ids.cinema, name: 'Room 1' },
      { id: ids.otherRoom, cinema_id: ids.cinema, name: 'Room 2' },
    ]);
    await trx('room_formats').insert([ids.room, ids.otherRoom].map((room_id) => ({ room_id, format: '2D' })));
    await trx('movies').insert({ id: ids.movie, title: 'Movie', synopsis: 'Synopsis', duration_minutes: 120,
      release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' });
    const seat = (id, letter, row_index, column_index, seat_type = 'standard', room_id = ids.room) => ({
      id, room_id, label: `${letter}${column_index + 1}`, row_index, column_index, seat_type,
    });
    await trx('seats').insert([
      ...D.map((id, index) => seat(id, 'D', 2, index, index === 1 ? 'double' : 'vip')),
      ...C.map((id, index) => seat(id, 'C', 1, index * 2)),
      ...A.map((id, index) => seat(id, 'A', 0, index)),
      seat(ids.otherSeat, 'A', 0, 0, 'standard', ids.otherRoom),
    ]);
    const showtime = (id, room_id, starts_at, status = 'on_sale') => ({
      id, movie_id: ids.movie, room_id, format: '2D', starts_at,
      ends_at: new Date(Date.parse(starts_at) + 120 * MINUTE), status,
    });
    await trx('showtimes').insert([
      showtime(ids.show, ids.room, SHOW_STARTS),
      showtime(ids.show2, ids.room, '2030-01-10T18:00:00Z'),
      showtime(ids.draft, ids.room, '2030-01-11T12:00:00Z', 'draft'),
      showtime(ids.otherShow, ids.otherRoom, SHOW_STARTS),
    ]);
    await trx('showtime_prices').insert([ids.show, ids.show2, ids.otherShow].flatMap((showtime_id) =>
      ['standard', 'vip', 'double'].map((seat_type) => ({ showtime_id, seat_type, amount: 80000 }))));
    await trx('users').insert(users.map((id) => ({
      id, email: `${id}@example.com`, password_hash: 'x', full_name: 'Khách',
    })));
    await trx('users').insert({ id: staff, email: `${staff}@example.com`, password_hash: 'x',
      full_name: 'Nhân viên', role: 'staff', cinema_id: ids.cinema });
  });
});

function createHoldApp(options = {}) {
  return createApp({ routes: [['/api', createHoldRouter({
    db, authenticate: createAuthenticate(jwtConfig), tokenSecret, now, ...options,
  })]] });
}
function hold(seatIds, patch = {}) {
  return service.createHold({ showtimeId: ids.show, seatIds, idempotencyKey: randomUUID(), userId: null, ip: IP, ...patch });
}
function release(result, patch = {}) {
  return service.releaseHold({ holdId: result.holdId, holdToken: result.holdToken, userId: null, ...patch });
}
async function statuses(showtimeId = ids.show) {
  const { seats } = await service.getAvailability(showtimeId);
  return Object.fromEntries(seats.map((seat) => [seat.seatId, seat.status]));
}
function claims(showtimeId = ids.show) {
  return db('seat_hold_seats').where({ showtime_id: showtimeId, is_active: true });
}
async function rowCounts() {
  const count = async (table) => Number((await db(table).count('* AS total').first()).total);
  return [await count('seat_holds'), await count('seat_hold_seats')];
}
function convert(holdId) {
  // Giả lập D6 xác nhận đơn.
  return db('seat_holds').where({ id: holdId }).update({ status: 'converted', expires_at: null });
}
function later(iso, ms) { return new Date(Date.parse(iso) + ms).toISOString(); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function settled(promise) {
  return promise.then((value) => ({ value }), (error) => ({ error }));
}
async function waitForWaiters(expected) {
  let waiting;
  for (let i = 0; i < 300; i++) {
    const { rows } = await adminDb.raw(
      "SELECT count(*)::int AS total FROM pg_stat_activity WHERE application_name = ? AND wait_event_type = 'Lock'",
      [schema],
    );
    waiting = rows[0].total;
    if (waiting >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Chỉ ${waiting}/${expected} request chờ khóa như dự kiến`);
}
// Giữ khóa để mọi request chắc chắn chạy chồng nhau, rồi nhả cùng lúc.
async function whileLocked(lock, operations, beforeCommit) {
  const blocker = await db.transaction();
  let pending = [];
  try {
    await lock(blocker);
    pending = operations.map((operation) => settled(operation()));
    await waitForWaiters(operations.length);
    await beforeCommit?.();
    await blocker.commit();
    return await Promise.all(pending);
  } finally {
    if (!blocker.isCompleted()) await blocker.rollback();
    await Promise.all(pending);
  }
}
const lockSeats = (seatIds) => (trx) => trx('seats').whereIn('id', seatIds).orderBy('id').forUpdate();
const succeeded = (results) => results.filter((result) => !result.error).map((result) => result.value);
const errorCodes = (results) => results.filter((result) => result.error).map((result) => result.error.code);

async function bearer(id, role = 'customer') {
  return `Bearer ${await signAccessToken({ id, role, cinema_id: role === 'staff' ? ids.cinema : null }, jwtConfig)}`;
}
function post(seatIds, { showtimeId = ids.show, key = randomUUID(), ip = IP, authorization, body, client = app } = {}) {
  const req = request(client).post(`/api/showtimes/${showtimeId}/holds`).set('X-Forwarded-For', ip);
  if (key !== null) req.set('Idempotency-Key', key);
  if (authorization) req.set('Authorization', authorization);
  return req.send(body ?? { seatIds });
}
function del(holdId, holdToken, authorization) {
  const req = request(app).delete(`/api/holds/${holdId}`);
  if (holdToken !== undefined) req.set('X-Hold-Token', holdToken);
  if (authorization) req.set('Authorization', authorization);
  return req;
}
function expectError(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.headers['cache-control']).toBe('no-store');
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error).toMatchObject({ code: code ?? expect.any(String), message: expect.any(String) });
}

describe('D5 giữ ghế đồng thời', () => {
  it('10 người giữ cùng một ghế: đúng một người thành công', async () => {
    const results = await whileLocked(lockSeats([C[0]]), users.map((userId) => () => hold([C[0]], { userId })));
    expect(succeeded(results)).toHaveLength(1);
    expect(errorCodes(results)).toEqual(Array(9).fill('SEAT_UNAVAILABLE'));
    expect(await claims()).toEqual([expect.objectContaining({ hold_id: succeeded(results)[0].holdId, seat_id: C[0] })]);
    expect(await rowCounts()).toEqual([1, 1]);
  });
  it('bộ ghế giao nhau gửi ngược thứ tự: không deadlock, không ghi một phần', async () => {
    for (let round = 0; round < 5; round++) {
      const results = await whileLocked(lockSeats(C), [
        () => hold([C[0], C[1], C[2]], { userId: users[0] }),
        () => hold([C[3], C[2], C[1]], { userId: users[1] }),
      ]);
      expect(errorCodes(results)).toEqual(['SEAT_UNAVAILABLE']);
      const [winner] = succeeded(results);
      expect((await claims()).map((row) => row.seat_id).sort()).toEqual(winner.seatIds);
      expect(await rowCounts()).toEqual([1, 3]);
      await db('seat_hold_seats').del();
      await db('seat_holds').del();
    }
  });
  it('bộ ghế không giao nhau trong cùng hàng đều thành công', async () => {
    const results = await whileLocked(lockSeats(C), [
      () => hold([C[0], C[2]], { userId: users[0] }), () => hold([C[3], C[1]], { userId: users[1] }),
    ]);
    expect(errorCodes(results)).toEqual([]);
    expect(await claims()).toHaveLength(4);
  });
  it('hai lượt giữ hợp lệ riêng lẻ nhưng cùng nhau bỏ lại ghế lẻ: chỉ một lượt thành công', async () => {
    // ..XX...... và .....XX...: ghế ở giữa bị kẹp dù lượt nào ghi trước.
    const pairs = [[A[2], A[3]], [A[5], A[6]]];
    for (const pair of pairs) await release(await hold(pair));
    const results = await whileLocked(lockSeats(A), pairs.map((pair, index) => () => hold(pair, { userId: users[index] })));
    expect(succeeded(results)).toHaveLength(1);
    expect(errorCodes(results)).toEqual(['ORPHAN_SEAT']);
    expect(await claims()).toHaveLength(2);
  });
  it('cùng idempotency key gửi đồng thời chỉ tạo một hold và trả kết quả giống nhau', async () => {
    const idempotencyKey = randomUUID();
    const results = await whileLocked(lockSeats(C), Array.from({ length: 6 }, () => () => hold([C[0]], { idempotencyKey })));
    expect(errorCodes(results)).toEqual([]);
    for (const value of succeeded(results)) expect(value).toEqual(results[0].value);
    expect(await rowCounts()).toEqual([1, 1]);
  });
  it.each([
    ['người dùng', () => users[0], 3],
    ['IP khách', () => null, 5],
  ])('request đồng thời trên hai suất không vượt hạn mức theo %s', async (name, userId, limit) => {
    const results = await whileLocked(lockSeats(C), C.slice(0, 8).map((seatId, index) => () => hold([seatId], {
      userId: userId(), showtimeId: index % 2 ? ids.show : ids.show2,
    })));
    expect(succeeded(results)).toHaveLength(limit);
    expect(errorCodes(results)).toEqual(Array(8 - limit).fill('RATE_LIMITED'));
    expect(await rowCounts()).toEqual([limit, limit]);
  });
  it('đọc lại giờ sau khi chờ khóa ghế: suất vừa bắt đầu bị từ chối', async () => {
    const [result] = await whileLocked(lockSeats(C), [() => hold([C[0]])], () => { clock = SHOW_STARTS; });
    expect(result.error).toMatchObject({ status: 409, code: 'SHOWTIME_NOT_BOOKABLE' });
    expect(await rowCounts()).toEqual([0, 0]);
  });
  it('đọc lại giờ sau khi chờ khóa ghế: hold cũ vừa hết hạn, hạn mới tính từ giờ mới', async () => {
    const old = await hold([C[0]]);
    const [result] = await whileLocked(lockSeats(C), [() => hold([C[0]], { userId: users[0] })],
      () => { clock = old.expiresAt; });
    expect(result.error).toBeUndefined();
    expect(result.value.expiresAt).toBe(later(old.expiresAt, 10 * MINUTE));
  });
  it('hai lượt nhả đồng thời đều thành công', async () => {
    const result = await hold([C[0]]);
    const results = await whileLocked((trx) => trx('seat_holds').where({ id: result.holdId }).forUpdate(),
      [() => release(result), () => release(result)]);
    expect(results).toEqual([{ value: undefined }, { value: undefined }]);
    expect(await claims()).toEqual([]);
  });
});

describe('D5 hết hạn và trạng thái ghế', () => {
  it('giữ tới sát hạn, trống đúng lúc hết hạn; nhả hold cũ không ảnh hưởng người giữ mới', async () => {
    const old = await hold([C[0]], { userId: users[0] });
    expect(old.expiresAt).toBe(later(START, 10 * MINUTE));
    clock = later(old.expiresAt, -1);
    expect((await statuses())[C[0]]).toBe('held');
    await expect(hold([C[0]])).rejects.toMatchObject({ status: 409, code: 'SEAT_UNAVAILABLE' });

    clock = old.expiresAt;
    expect((await statuses())[C[0]]).toBe('available');
    const next = await hold([C[0]]);
    expect(await release(old, { userId: users[0] })).toBeUndefined();
    expect((await statuses())[C[0]]).toBe('held');
    expect((await claims()).map((row) => row.hold_id)).toEqual([next.holdId]);
    await expect(hold([C[0]], { userId: users[1] })).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE' });
  });
  it('trả available/held/booked đúng thứ tự sơ đồ ghế; ghế đã bán không hết hạn', async () => {
    const booked = await hold([C[1], D[1]]);
    await convert(booked.holdId);
    await hold([C[0]]);
    const result = await service.getAvailability(ids.show);
    expect(availabilityDto.safeParse(result).success).toBe(true);
    expect(result).toMatchObject({ showtimeId: ids.show, asOf: START });
    const map = await createShowtimeService(db, { now }).getSeatMap(ids.show);
    expect(result.seats.map((seat) => seat.seatId)).toEqual(map.seats.map((seat) => seat.id));
    expect(result.seats.map((seat) => seat.seatId)).toEqual([...A, ...C, ...D]);
    const expected = { [C[0]]: 'held', [C[1]]: 'booked', [D[1]]: 'booked' };
    for (const seat of result.seats) expect(seat.status).toBe(expected[seat.seatId] ?? 'available');

    clock = later(START, 60 * MINUTE);
    expect(await statuses()).toMatchObject({ [C[0]]: 'available', [C[1]]: 'booked', [D[1]]: 'booked' });
    await expect(hold([C[1]])).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE' });
  });
  it('404 cho suất không tồn tại, draft hoặc phòng ngừng hoạt động', async () => {
    await expect(service.getAvailability(randomUUID())).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(service.getAvailability(ids.draft)).rejects.toMatchObject({ status: 404 });
    await db('rooms').where({ id: ids.room }).update({ is_active: false });
    await expect(service.getAvailability(ids.show)).rejects.toMatchObject({ status: 404 });
  });
  it('cùng ghế ở hai suất của một phòng độc lập với nhau', async () => {
    const first = await hold([C[0]]);
    expect((await statuses(ids.show2))[C[0]]).toBe('available');
    await hold([C[0]], { showtimeId: ids.show2, userId: users[0] });
    await release(first);
    expect((await statuses())[C[0]]).toBe('available');
    expect((await statuses(ids.show2))[C[0]]).toBe('held');
  });
});

describe('D5 idempotency và điều kiện giữ ghế', () => {
  it('gửi lại cùng key trả nguyên kết quả đầu, kể cả khi đã nhả, hết hạn, đã bán hoặc suất đã chiếu', async () => {
    const input = { idempotencyKey: randomUUID(), userId: users[0] };
    const first = await hold([C[1], C[0]], input);
    expect(holdDto.safeParse(first).success).toBe(true);
    expect(first).toMatchObject({ showtimeId: ids.show, seatIds: [C[0], C[1]].sort() });
    expect(await hold([C[0], C[1]], input)).toEqual(first);
    const soldInput = { idempotencyKey: randomUUID(), userId: users[0] };
    const sold = await hold([C[2]], soldInput);
    await hold([C[3]], { userId: users[0] });
    expect(await hold([C[1], C[0]], input)).toEqual(first);
    await release(first, { userId: users[0] });
    expect(await hold([C[1], C[0]], input)).toEqual(first);
    expect(await claims()).toHaveLength(2);
    await convert(sold.holdId);
    expect(await hold([C[2]], soldInput)).toEqual(sold);
    clock = SHOW_STARTS;
    expect(await hold([C[1], C[0]], input)).toEqual(first);
    expect(await rowCounts()).toEqual([3, 4]);
  });
  it('cùng key nhưng khác ghế hoặc khác suất nhận IDEMPOTENCY_CONFLICT', async () => {
    const idempotencyKey = randomUUID();
    await hold([C[0], C[1]], { idempotencyKey });
    for (const [seatIds, patch] of [[[C[0]], {}], [[C[0], C[2]], {}], [[C[0], C[1], C[2]], {}],
      [[C[0], C[1]], { showtimeId: ids.show2 }]]) {
      await expect(hold(seatIds, { idempotencyKey, ...patch }))
        .rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });
    }
    expect(await rowCounts()).toEqual([1, 2]);
  });
  it('khách và từng người dùng dùng cùng key không ảnh hưởng nhau', async () => {
    const idempotencyKey = randomUUID();
    const results = [];
    for (const [index, userId] of [null, users[0], users[1]].entries()) {
      results.push(await hold([C[index]], { idempotencyKey, userId }));
    }
    expect(new Set(results.map((result) => result.holdId)).size).toBe(3);
    expect(new Set(results.map((result) => result.holdToken)).size).toBe(3);
    // Trùng cả ghế cũng không được nhận lại token của người khác.
    await expect(hold([C[0]], { idempotencyKey, userId: users[2] })).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE' });
  });
  it('404 cho suất không tồn tại và ghế ngoài phòng', async () => {
    await expect(hold([C[0]], { showtimeId: randomUUID() })).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(hold([ids.otherSeat])).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    await expect(hold([C[0], ids.otherSeat])).rejects.toMatchObject({ status: 404 });
    await expect(hold([C[0], randomUUID()])).rejects.toMatchObject({ status: 404 });
    expect(await rowCounts()).toEqual([0, 0]);
  });
  it('409 khi suất draft, đã tới giờ hoặc thiếu giá', async () => {
    await expect(hold([C[0]], { showtimeId: ids.draft })).rejects.toMatchObject({ status: 409, code: 'SHOWTIME_NOT_BOOKABLE' });
    clock = SHOW_STARTS;
    await expect(hold([C[0]])).rejects.toMatchObject({ code: 'SHOWTIME_NOT_BOOKABLE' });
    clock = START;
    await db('showtime_prices').where({ showtime_id: ids.show, seat_type: 'vip' }).del();
    await expect(hold([C[0]])).rejects.toMatchObject({ status: 409, code: 'PRICE_RULE_MISSING' });
    expect(await rowCounts()).toEqual([0, 0]);
  });
  it('một ghế bận làm cả yêu cầu thất bại, không ghi gì', async () => {
    await hold([C[1]]);
    await expect(hold([C[0], C[1], C[2]], { userId: users[0] })).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE' });
    expect(await rowCounts()).toEqual([1, 1]);
    expect(await statuses()).toMatchObject({ [C[0]]: 'available', [C[2]]: 'available' });
  });
  it('ORPHAN_SEAT dựa trên ghế đang bận thật; SEAT_UNAVAILABLE được kiểm tra trước', async () => {
    await expect(hold([A[1]])).rejects.toMatchObject({ status: 422, code: 'ORPHAN_SEAT' });
    expect(await rowCounts()).toEqual([0, 0]);
    const first = await hold([A[0]]);
    await expect(hold([A[0], A[2]])).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE' });
    await expect(hold([A[2]])).rejects.toMatchObject({ code: 'ORPHAN_SEAT' });
    await release(await hold([A[1]]));
    clock = first.expiresAt;
    await expect(hold([A[1]])).rejects.toMatchObject({ code: 'ORPHAN_SEAT' });
    await hold([D[1]]);
    await hold([D[0]]);
  });
  it('mỗi người dùng tối đa 3 hold còn hạn; hold đã nhả, hết hạn, đã bán không tính', async () => {
    const userId = users[0];
    const first = await hold([C[0]], { userId });
    const second = await hold([C[1]], { userId, ip: '198.51.100.1' });
    await hold([C[2]], { userId, showtimeId: ids.show2 });
    await expect(hold([C[3]], { userId, ip: '198.51.100.2' })).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    await hold([C[3]], { userId: users[1] });
    await release(first, { userId });
    await hold([C[4]], { userId });
    await expect(hold([C[5]], { userId })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    await convert(second.holdId);
    await hold([C[5]], { userId });
    clock = later(START, 10 * MINUTE);
    for (const seatId of C.slice(6, 9)) await hold([seatId], { userId });
    await expect(hold([C[9]], { userId })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });
  it('khách tối đa 5 hold mỗi IP; hold của người đăng nhập, đã nhả, hết hạn không tính', async () => {
    await hold([C[0]], { userId: users[0] });
    const guests = [];
    for (const seatId of C.slice(1, 6)) guests.push(await hold([seatId]));
    await expect(hold([C[6]])).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    await hold([C[6]], { ip: '198.51.100.1' });
    await hold([C[7]], { userId: users[1] });
    await release(guests[0]);
    await hold([C[1]]);
    await expect(hold([C[8]])).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    clock = later(START, 10 * MINUTE);
    await hold([C[8]]);
  });
});

describe('D5 nhả ghế và chốt chặn CSDL', () => {
  it('nhả xong ghế trống ngay; nhả lại hoặc nhả hold hết hạn vẫn thành công', async () => {
    const first = await hold([C[0], C[1]]);
    expect(await release(first)).toBeUndefined();
    expect(await statuses()).toMatchObject({ [C[0]]: 'available', [C[1]]: 'available' });
    expect(await claims()).toEqual([]);
    const next = await hold([C[0]], { userId: users[0] });
    expect(await release(first)).toBeUndefined();
    expect((await claims()).map((row) => row.hold_id)).toEqual([next.holdId]);
    clock = next.expiresAt;
    expect(await release(next, { userId: users[0] })).toBeUndefined();
  });
  it('404 khi sai ID, sai token hoặc không phải chủ hold; hold khách chỉ cần token', async () => {
    const guest = await hold([C[0]]);
    const owned = await hold([C[1]], { userId: users[0] });
    for (const [result, patch] of [
      [guest, { holdId: randomUUID() }],
      [guest, { holdToken: 'x'.repeat(43) }],
      [guest, { holdToken: owned.holdToken }],
      [owned, {}],
      [owned, { userId: users[1] }],
      [owned, { userId: users[0], holdToken: guest.holdToken }],
    ]) await expect(release(result, patch)).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(await claims()).toHaveLength(2);
    await release(guest, { userId: users[1] });
    await release(owned, { userId: users[0] });
    expect(await claims()).toEqual([]);
  });
  it('hold đã chuyển thành đơn trả 409 và ghế vẫn booked', async () => {
    const result = await hold([C[0]]);
    await convert(result.holdId);
    await expect(release(result)).rejects.toMatchObject({ status: 409, code: 'INVALID_HOLD_STATE' });
    await expect(release(result, { holdToken: 'x'.repeat(43) })).rejects.toMatchObject({ status: 404 });
    expect((await statuses())[C[0]]).toBe('booked');
  });
  it('ghi thẳng lượt chiếm trùng bị chặn 23505; lượt không còn hiệu lực thì được', async () => {
    await hold([C[0]]);
    const id = randomUUID();
    const expiresAt = later(START, MINUTE);
    await db('seat_holds').insert({ id, showtime_id: ids.show, token_hash: sha256(id), ip_hash: sha256('ip'),
      idempotency_key: randomUUID(), expires_at: expiresAt, initial_expires_at: expiresAt });
    const claim = { hold_id: id, showtime_id: ids.show, seat_id: C[0] };
    await expect(db('seat_hold_seats').insert(claim)).rejects.toMatchObject({ code: '23505' });
    await db('seat_hold_seats').insert({ ...claim, is_active: false });
    expect(await claims()).toHaveLength(1);
  });
  it('CSDL chỉ lưu hash của token và hash có khóa của IP', async () => {
    const first = await hold([C[0]]);
    await hold([C[1]]);
    await createHoldService(db, { tokenSecret: `${tokenSecret}-khac`, now })
      .createHold({ showtimeId: ids.show, seatIds: [C[2]], idempotencyKey: randomUUID(), userId: null, ip: IP });
    const rows = await db('seat_holds');
    const row = rows.find((item) => item.id === first.holdId);
    expect(first.holdToken).toMatch(/^[\w-]{43}$/);
    expect(row.token_hash).toBe(sha256(first.holdToken));
    expect(row.ip_hash).not.toBe(sha256(IP));
    expect(JSON.stringify(rows)).not.toContain(first.holdToken);
    expect(JSON.stringify(rows)).not.toContain(IP);
    // Cùng IP cùng khóa cho một hash; đổi khóa thì hash đổi.
    expect(new Set(rows.map((item) => item.ip_hash)).size).toBe(2);
  });
});

describe('D5 HTTP', () => {
  it('khách: POST 201, GET held, gửi lại cùng key, DELETE 204 hai lần', async () => {
    const key = randomUUID();
    const res = await post([C[1], C[0]], { key });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Object.keys(res.body)).toEqual(['data']);
    expect(holdDto.safeParse(res.body.data).success).toBe(true);
    expect(res.body.data).toMatchObject({ seatIds: [C[0], C[1]].sort(), expiresAt: later(START, 10 * MINUTE) });
    const again = await post([C[0], C[1]], { key });
    expect([again.status, again.body]).toEqual([201, res.body]);

    const seats = await request(app).get(`/api/showtimes/${ids.show}/seat-availability`);
    expect(seats.status).toBe(200);
    expect(seats.headers['cache-control']).toBe('no-store');
    expect(availabilityDto.safeParse(seats.body.data).success).toBe(true);
    expect(seats.body.data.seats.filter((seat) => seat.status === 'held').map((seat) => seat.seatId).sort())
      .toEqual(res.body.data.seatIds);

    for (let i = 0; i < 2; i++) {
      const released = await del(res.body.data.holdId, res.body.data.holdToken);
      expect([released.status, released.text]).toEqual([204, '']);
      expect(released.headers['cache-control']).toBe('no-store');
    }
  });
  it('người dùng đăng nhập: hold gắn tài khoản, chỉ đúng người đó nhả được', async () => {
    const res = await post([C[0]], { authorization: await bearer(users[0]) });
    expect(res.status).toBe(201);
    const { holdId, holdToken } = res.body.data;
    expect((await db('seat_holds').where({ id: holdId }).first()).user_id).toBe(users[0]);
    expectError(await del(holdId, holdToken), 404, 'NOT_FOUND');
    expectError(await del(holdId, holdToken, await bearer(users[1])), 404, 'NOT_FOUND');
    expect((await del(holdId, holdToken, await bearer(users[0]))).status).toBe(204);
  });
  it('400 cho header, body hoặc ID không hợp lệ', async () => {
    const responses = [
      await post([C[0]], { key: null }),
      await post([C[0]], { key: 'khong-phai-uuid' }),
      await post([C[0]], { showtimeId: 'abc' }),
      await post([]),
      await post(Array.from({ length: 9 }, () => randomUUID())),
      await post([C[0], C[0]]),
      await post([C[0], C[0].toUpperCase()]),
      await post(['abc']),
      await post(null, { body: {} }),
      await post(null, { body: { seatIds: [C[0]], userId: users[0] } }),
      await request(app).get('/api/showtimes/abc/seat-availability'),
      await del('abc', 'x'.repeat(43)),
    ];
    for (const res of responses) expectError(res, 400);
    expect(await rowCounts()).toEqual([0, 0]);
  });
  it('401 khi Bearer sai, tài khoản không còn hoặc bị khóa; 403 cho staff', async () => {
    await db('users').where({ id: users[1] }).update({ locked_at: START });
    const forged = await signAccessToken({ id: users[0], role: 'customer' },
      { ...jwtConfig, JWT_ACCESS_SECRET: 'mot-khoa-khac-dai-it-nhat-32-byte-de-gia-mao' });
    for (const authorization of ['Bearer sai', `Bearer ${forged}`, 'Basic abc', await bearer(randomUUID()),
      await bearer(users[1])]) {
      expectError(await post([C[0]], { authorization }), 401, 'UNAUTHORIZED');
    }
    expectError(await post([C[0]], { authorization: await bearer(staff, 'staff') }), 403, 'FORBIDDEN');
    expect(await rowCounts()).toEqual([0, 0]);
  });
  it('DELETE: 401 khi thiếu/sai dạng token hoặc Bearer sai, 404 khi sai token, 409 khi đã bán', async () => {
    const { holdId, holdToken } = (await post([C[0]])).body.data;
    expectError(await del(holdId), 401, 'UNAUTHORIZED');
    expectError(await del(holdId, 'ngan'), 401, 'UNAUTHORIZED');
    expectError(await del(holdId, holdToken, 'Bearer sai'), 401, 'UNAUTHORIZED');
    expectError(await del(holdId, 'x'.repeat(43)), 404, 'NOT_FOUND');
    expectError(await del(randomUUID(), holdToken), 404, 'NOT_FOUND');
    await convert(holdId);
    expectError(await del(holdId, holdToken), 409, 'INVALID_HOLD_STATE');
  });
  it('lỗi nghiệp vụ đúng status và định dạng', async () => {
    const key = randomUUID();
    await post([C[0]], { key });
    expectError(await post([C[1]], { key }), 409, 'IDEMPOTENCY_CONFLICT');
    expectError(await post([C[0]]), 409, 'SEAT_UNAVAILABLE');
    expectError(await post([A[1]]), 422, 'ORPHAN_SEAT');
    expectError(await post([ids.otherSeat]), 404, 'NOT_FOUND');
    expectError(await post([C[1]], { showtimeId: ids.draft }), 409, 'SHOWTIME_NOT_BOOKABLE');
    expectError(await request(app).get(`/api/showtimes/${ids.draft}/seat-availability`), 404, 'NOT_FOUND');
  });
  it('hạn mức khách tính theo IP của client', async () => {
    for (const seatId of C.slice(0, 5)) expect((await post([seatId])).status).toBe(201);
    expectError(await post([C[5]]), 429, 'RATE_LIMITED');
    expect((await post([C[5]], { ip: '198.51.100.9' })).status).toBe(201);
  });
  it('router nhận cấu hình thời hạn, hạn mức; limiter chỉ áp dụng cho POST', async () => {
    let calls = 0;
    const client = createHoldApp({ holdMinutes: 2, maxActivePerIp: 1, maxActivePerUser: 1,
      limiter: (req, res, next) => { calls++; next(); } });
    const authorization = await bearer(users[0]);
    const first = await post([C[0]], { client });
    expect(first.body.data.expiresAt).toBe(later(START, 2 * MINUTE));
    expectError(await post([C[1]], { client }), 429, 'RATE_LIMITED');
    expect((await post([C[1]], { client, authorization })).status).toBe(201);
    expectError(await post([C[2]], { client, authorization }), 429, 'RATE_LIMITED');
    expect(calls).toBe(4);
    await request(client).get(`/api/showtimes/${ids.show}/seat-availability`);
    await request(client).delete(`/api/holds/${first.body.data.holdId}`).set('X-Hold-Token', first.body.data.holdToken);
    expect(calls).toBe(4);
  });
});
