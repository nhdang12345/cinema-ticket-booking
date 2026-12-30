import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { createShowtimeRouter } from '../../src/modules/showtimes/router.js';
import { createShowtimeService, getBookableShowtime } from '../../src/modules/showtimes/service.js';
import { createCinemaService } from '../../src/modules/cinemas/service.js';
import { createCatalogService } from '../../src/modules/catalog/service.js';
import * as s from '../../src/modules/showtimes/schemas.js';

const schema = `tv2_b5_${randomUUID().replaceAll('-', '')}`;
let adminDb;
let db;
let created = false;
let ids;
let clock;
let service;
const admin = { userId: randomUUID(), role: 'admin' };
const now = () => new Date(clock);

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv2_b5_[a-f0-9]{32}$/.test(schema)) {
    throw new Error('Từ chối thao tác schema ngoài CSDL test');
  }
}

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase();
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  created = true;
  db = knex({ ...config, searchPath: [schema], pool: { ...config.pool, min: 0, max: 6 },
    migrations: { ...config.migrations, schemaName: schema } });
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
  ids = Object.fromEntries(['cinema', 'otherCinema', 'room', 'secondRoom', 'otherRoom', 'movie', 'shortMovie',
    'standard', 'vip', 'double'].map((key) => [key, randomUUID()]));
  clock = '2030-01-10T10:00:00Z';
  service = createShowtimeService(db, { now });
  await db.transaction(async (trx) => {
    for (const table of ['showtime_prices', 'showtimes', 'seats', 'room_formats', 'price_rules',
      'movie_genres', 'rooms', 'movies', 'genres', 'combos', 'cinemas']) await trx(table).del();
    await trx('cinemas').insert([
      { id: ids.cinema, name: 'Cinema A', city: 'City', address: 'Address A' },
      { id: ids.otherCinema, name: 'Cinema B', city: 'City', address: 'Address B' },
    ]);
    await trx('rooms').insert([
      { id: ids.room, cinema_id: ids.cinema, name: 'Room A1' },
      { id: ids.secondRoom, cinema_id: ids.cinema, name: 'Room A2' },
      { id: ids.otherRoom, cinema_id: ids.otherCinema, name: 'Room B1' },
    ]);
    await trx('room_formats').insert([ids.room, ids.secondRoom, ids.otherRoom]
      .map((room_id) => ({ room_id, format: '2D' })));
    await trx('movies').insert([
      { id: ids.movie, title: 'Movie', synopsis: 'Synopsis', duration_minutes: 120,
        release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' },
      { id: ids.shortMovie, title: 'Short movie', synopsis: 'Synopsis', duration_minutes: 90,
        release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' },
    ]);
    await trx('seats').insert(['standard', 'vip', 'double'].map((seat_type, column_index) => ({
      id: ids[seat_type], room_id: ids.room, label: `A${column_index + 1}`,
      row_index: 0, column_index, seat_type,
    })));
    await trx('price_rules').insert(['standard', 'vip', 'double'].map((seat_type, index) => ({
      id: randomUUID(), cinema_id: ids.cinema, format: '2D', seat_type, amount: [80000, 100000, 150000][index],
    })));
  });
});

function input(patch = {}) {
  return { movieId: ids.movie, roomId: ids.room, format: '2D', startsAt: '2030-01-10T12:00:00Z', ...patch };
}
function manager() { return { userId: randomUUID(), role: 'manager', cinemaId: ids.cinema }; }
function app(auth = admin) {
  // Fixture test, không phải cơ chế giả lập xác thực trong server.
  return createApp({ routes: [
    ['/', (req, res, next) => { req.auth = auth; next(); }],
    ['/', createShowtimeRouter({ db, now })],
  ] });
}
function draft(patch = {}, auth = admin) {
  return service.createShowtime(s.showtimeCreate.parse(input(patch)), auth);
}
async function published() {
  const result = await draft();
  return service.changeStatus(result.id, 'on_sale', admin);
}
async function expectDraftWithoutPrices(id) {
  expect((await db('showtimes').where({ id }).first()).status).toBe('draft');
  expect(await db('showtime_prices').where({ showtime_id: id })).toEqual([]);
}
function settled(promise) {
  return promise.then((value) => ({ value }), (error) => ({ error }));
}
async function pid(trx) { return (await trx.raw('SELECT pg_backend_pid() AS pid')).rows[0].pid; }
async function waitForWaiter(blockerPid) {
  for (let i = 0; i < 200; i++) {
    const { rows } = await db.raw(
      'SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid))) AS waiting', [blockerPid],
    );
    if (rows[0].waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Request không chờ khóa như dự kiến');
}

describe('B5 draft HTTP and cinema scope', () => {
  it('A6: Bearer JWT kiểm tra vai trò và phạm vi rạp trên route suất chiếu', async () => {
    const config = {
      JWT_ACCESS_SECRET: 'a6-integration-test-secret-at-least-32-bytes',
      JWT_ISSUER: 'cinema-api-test',
      JWT_AUDIENCE: 'cinema-web-test',
      JWT_ACCESS_TTL_SECONDS: 900,
    };

    const showtimeA = await draft();
    const showtimeB = await draft({ roomId: ids.otherRoom });

    const securedApp = createApp({
      routes: [
        ['/api/admin', createAuthenticate(config)],
        ['/api', createShowtimeRouter({ db, now })],
      ],
    });

    async function getShowtime(id, user) {
      const req = request(securedApp).get(`/api/admin/showtimes/${id}`);

      if (user) {
        const token = await signAccessToken(user, config);
        return req.set('Authorization', `Bearer ${token}`);
      }

      return req;
    }

    const managerA = {
      id: randomUUID(),
      role: 'manager',
      cinema_id: ids.cinema,
    };

    expect((await getShowtime(showtimeA.id)).status).toBe(401);
    expect((await getShowtime(showtimeA.id, {
      id: randomUUID(), role: 'customer',
    })).status).toBe(403);

    expect((await getShowtime(showtimeA.id, {
      id: randomUUID(), role: 'manager',
    })).status).toBe(403);

    expect((await getShowtime(showtimeA.id, managerA)).status).toBe(200);
    expect((await getShowtime(showtimeB.id, managerA)).status).toBe(404);
    expect((await getShowtime(showtimeB.id, {
      id: randomUUID(), role: 'admin',
    })).status).toBe(200);
  });

  it('POST 201, GET 200 và DTO đúng schema, draft không có giá', async () => {
    const res = await request(app()).post('/admin/showtimes').send(input());
    expect(res.status).toBe(201);
    const showtime = res.body.data;
    expect(s.showtimeDetailDto.safeParse(showtime).success).toBe(true);
    expect(showtime).toMatchObject({ cinemaId: ids.cinema, status: 'draft', seatPrices: [],
      startsAt: '2030-01-10T12:00:00.000Z', endsAt: '2030-01-10T14:00:00.000Z' });
    expect(res.headers['x-request-id']).toBeTruthy();
    expect((await request(app()).get(`/admin/showtimes/${showtime.id}`)).status).toBe(200);
    expect((await request(app()).get(`/admin/showtimes/${randomUUID()}`)).status).toBe(404);
  });
  it('PATCH tính lại endsAt và giữ field bị bỏ qua', async () => {
    const result = await draft();
    const res = await request(app()).patch(`/admin/showtimes/${result.id}`).send({ movieId: ids.shortMovie });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ movieId: ids.shortMovie, roomId: ids.room,
      startsAt: result.startsAt, endsAt: '2030-01-10T13:30:00.000Z' });
  });
  it('DELETE draft trả 204; xóa lại nhận 404', async () => {
    const result = await draft();
    expect((await request(app()).delete(`/admin/showtimes/${result.id}`)).status).toBe(204);
    expect((await request(app()).delete(`/admin/showtimes/${result.id}`)).status).toBe(404);
  });
  it('manager tạo/đọc/sửa/xóa trong rạp mình; kiểm tra phòng đích khi chuyển', async () => {
    const client = app(manager());
    const res = await request(client).post('/admin/showtimes').send(input());
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    expect((await request(client).get(`/admin/showtimes/${id}`)).status).toBe(200);
    expect((await request(client).patch(`/admin/showtimes/${id}`).send({ roomId: ids.otherRoom })).status).toBe(404);
    expect((await db('showtimes').where({ id }).first()).room_id).toBe(ids.room);
    expect((await request(client).patch(`/admin/showtimes/${id}`).send({ roomId: ids.secondRoom })).status).toBe(200);
    expect((await request(client).delete(`/admin/showtimes/${id}`)).status).toBe(204);
    expect((await request(client).post('/admin/showtimes').send(input({ roomId: ids.otherRoom }))).status).toBe(404);
  });
  it('manager không đọc/sửa/xóa/chuyển trạng thái suất ngoài rạp', async () => {
    const other = await draft({ roomId: ids.otherRoom });
    const client = app(manager());
    expect((await request(client).get(`/admin/showtimes/${other.id}`)).status).toBe(404);
    expect((await request(client).patch(`/admin/showtimes/${other.id}`).send({ roomId: ids.room })).status).toBe(404);
    expect((await request(client).delete(`/admin/showtimes/${other.id}`)).status).toBe(404);
    expect((await request(client).patch(`/admin/showtimes/${other.id}/status`).send({ status: 'on_sale' })).status).toBe(404);
  });
  it('danh sách phân trang ổn định, scope manager và filter cơ bản', async () => {
    const first = await draft();
    await draft({ roomId: ids.secondRoom });
    await draft({ roomId: ids.otherRoom });
    const res = await request(app(manager())).get('/admin/showtimes?pageSize=1&status=draft');
    expect(res.status).toBe(200);
    expect(s.listDto.safeParse(res.body).success).toBe(true);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    const page2 = await request(app(manager())).get('/admin/showtimes?pageSize=1&page=2');
    expect(page2.body.data[0].id).not.toBe(res.body.data[0].id);
    const filtered = await request(app(manager())).get(`/admin/showtimes?roomId=${ids.room}`);
    expect(filtered.body.data.map((row) => row.id)).toEqual([first.id]);
    expect((await request(app(manager())).get(`/admin/showtimes?cinemaId=${ids.otherCinema}`)).status).toBe(404);
    expect((await request(app(manager())).get(`/admin/showtimes?roomId=${ids.otherRoom}`)).status).toBe(404);
    expect((await request(app()).get('/admin/showtimes?page=100')).body.data).toEqual([]);
  });
  it.each(['movie', 'room', 'cinema'])('từ chối tài nguyên inactive: %s', async (key) => {
    await db(`${key}s`).where({ id: ids[key] }).update({ is_active: false });
    expect((await request(app()).post('/admin/showtimes').send(input())).status).toBe(409);
    expect(await db('showtimes')).toEqual([]);
  });
  it('phim/phòng không tồn tại 404, format phòng không hỗ trợ 400', async () => {
    expect((await request(app()).post('/admin/showtimes').send(input({ movieId: randomUUID() }))).status).toBe(404);
    expect((await request(app()).post('/admin/showtimes').send(input({ roomId: randomUUID() }))).status).toBe(404);
    expect((await request(app()).post('/admin/showtimes').send(input({ format: 'IMAX' }))).status).toBe(400);
  });
  it('FK booking bổ sung chặn xóa và rollback', async () => {
    const result = await draft();
    await db.schema.createTable('b5_booking_reference', (table) => {
      table.uuid('showtime_id').references('id').inTable('showtimes');
    });
    try {
      await db('b5_booking_reference').insert({ showtime_id: result.id });
      expect((await request(app()).delete(`/admin/showtimes/${result.id}`)).status).toBe(409);
      expect(await db('showtimes').where({ id: result.id }).first()).toBeTruthy();
    } finally { await db.schema.dropTable('b5_booking_reference'); }
  });
});

describe('B5 overlap and publication', () => {
  it('chặn chồng lịch/khoảng dọn phòng; chạm biên 15 phút được phép', async () => {
    const result = await draft();
    expect((await request(app()).post('/admin/showtimes').send(input())).body.error.code).toBe('SHOWTIME_OVERLAP');
    expect((await request(app()).post('/admin/showtimes').send(input({ startsAt: '2030-01-10T14:14:59Z' }))).status).toBe(409);
    expect((await request(app()).post('/admin/showtimes').send(input({ startsAt: '2030-01-10T14:15:00Z' }))).status).toBe(201);
    expect((await request(app()).patch(`/admin/showtimes/${result.id}`).send({ startsAt: result.startsAt })).status).toBe(200);
    expect((await request(app()).patch(`/admin/showtimes/${result.id}`).send({ startsAt: '2030-01-10T13:00:00Z' })).status).toBe(409);
    expect((await db('showtimes').where({ id: result.id }).first()).starts_at.toISOString()).toBe(result.startsAt);
  });
  it('hai request đồng thời cùng phòng/giờ chỉ tạo được một suất', async () => {
    const responses = await Promise.all([
      request(app()).post('/admin/showtimes').send(input()),
      request(app()).post('/admin/showtimes').send(input()),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await db('showtimes')).toHaveLength(1);
  });
  it('hai request chuyển phòng ngược nhau khóa cùng thứ tự và giữ lịch cũ khi trùng', async () => {
    const first = await draft();
    const second = await draft({ roomId: ids.secondRoom });
    const responses = await Promise.all([
      request(app()).patch(`/admin/showtimes/${first.id}`).send({ roomId: ids.secondRoom }),
      request(app()).patch(`/admin/showtimes/${second.id}`).send({ roomId: ids.room }),
    ]);
    expect(responses.map((res) => res.status)).toEqual([409, 409]);
    expect(responses.map((res) => res.body.error.code)).toEqual(['SHOWTIME_OVERLAP', 'SHOWTIME_OVERLAP']);
    expect((await db('showtimes').where({ id: first.id }).first()).room_id).toBe(ids.room);
    expect((await db('showtimes').where({ id: second.id }).first()).room_id).toBe(ids.secondRoom);
  });
  it('mở bán chốt đúng giá, hai request mở bán không ghi snapshot trùng', async () => {
    const result = await draft();
    const responses = await Promise.all([0, 1].map(() => request(app())
      .patch(`/admin/showtimes/${result.id}/status`).send({ status: 'on_sale' })));
    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    const prices = responses[0].body.data.seatPrices;
    expect(prices).toEqual([
      { seatType: 'double', amount: 150000 }, { seatType: 'standard', amount: 80000 }, { seatType: 'vip', amount: 100000 },
    ]);
    expect(await db('showtime_prices')).toHaveLength(3);
    expect(responses[1].body.data.seatPrices).toEqual(prices);
  });
  it.each(['missing', 'inactive'])('thiếu giá hoặc giá inactive rollback toàn bộ: %s', async (mode) => {
    const result = await draft();
    const query = db('price_rules').where({ seat_type: 'vip' });
    if (mode === 'missing') await query.del();
    else await query.update({ is_active: false });
    const res = await request(app()).patch(`/admin/showtimes/${result.id}/status`).send({ status: 'on_sale' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PRICE_RULE_MISSING');
    await expectDraftWithoutPrices(result.id);
  });
  it('phòng rỗng không được mở bán', async () => {
    const result = await draft({ roomId: ids.secondRoom });
    await expect(service.changeStatus(result.id, 'on_sale', admin)).rejects.toMatchObject({ code: 'SEAT_MAP_EMPTY' });
    await expectDraftWithoutPrices(result.id);
  });
  it.each(['movie', 'room', 'cinema'])('kiểm tra lại active khi mở bán: %s', async (key) => {
    const result = await draft();
    await db(`${key}s`).where({ id: ids[key] }).update({ is_active: false });
    await expect(service.changeStatus(result.id, 'on_sale', admin)).rejects.toMatchObject({ status: 409 });
    await expectDraftWithoutPrices(result.id);
  });
  it('quá giờ hoặc nhảy trạng thái nhận 409', async () => {
    const result = await draft();
    await expect(service.changeStatus(result.id, 'started', admin)).rejects.toMatchObject({ code: 'INVALID_SHOWTIME_TRANSITION' });
    clock = result.startsAt;
    await expect(service.changeStatus(result.id, 'on_sale', admin)).rejects.toMatchObject({ code: 'INVALID_SHOWTIME_TRANSITION' });
    await expectDraftWithoutPrices(result.id);
  });
  it('chuyển đúng giờ; chặn sửa/xóa sau mở bán; gọi lại trạng thái giữ giá', async () => {
    const result = await published();
    expect((await request(app()).patch(`/admin/showtimes/${result.id}`).send({ format: '2D' })).status).toBe(409);
    expect((await request(app()).delete(`/admin/showtimes/${result.id}`)).status).toBe(409);
    await expect(service.changeStatus(result.id, 'started', admin)).rejects.toMatchObject({ status: 409 });
    clock = result.startsAt;
    expect((await service.changeStatus(result.id, 'started', admin)).status).toBe('started');
    await expect(service.changeStatus(result.id, 'completed', admin)).rejects.toMatchObject({ status: 409 });
    clock = result.endsAt;
    expect((await service.changeStatus(result.id, 'completed', admin)).status).toBe('completed');
    expect((await service.changeStatus(result.id, 'completed', admin)).seatPrices).toEqual(result.seatPrices);
  });
  it('B3 giữ seat ID, B4 sửa giá không đổi snapshot và không được tắt phim đang bán', async () => {
    const result = await published();
    await expect(createCinemaService(db).replaceSeatMap(ids.room, { seats: [] }))
      .rejects.toMatchObject({ code: 'SEAT_MAP_LOCKED' });
    const rule = await db('price_rules').where({ seat_type: 'standard' }).first();
    await createCatalogService(db).updatePriceRule(rule.id, { amount: 99999 });
    await expect(createCatalogService(db).updateMovie(ids.movie, { isActive: false })).rejects.toMatchObject({ status: 409 });
    expect((await service.changeStatus(result.id, 'on_sale', admin)).seatPrices).toEqual(result.seatPrices);
    expect((await service.getShowtime(result.id)).seatPrices).toEqual(result.seatPrices);
    expect((await db('seats').where({ id: ids.double }).first()).id).toBe(ids.double);
  });
  it('sửa thời lượng phim sau completed không thay lịch hoặc thời lượng lịch sử trong DTO', async () => {
    const result = await published();
    clock = result.endsAt;
    await service.advanceDueShowtimes();
    await createCatalogService(db).updateMovie(ids.movie, { durationMinutes: 90 });
    const historical = await service.getShowtime(result.id);
    expect(historical.movie.durationMinutes).toBe(120);
    expect(historical.endsAt).toBe(result.endsAt);
    expect(historical.seatPrices).toEqual(result.seatPrices);
  });
});

describe('B5 public reads, booking helper and state job', () => {
  it('public ẩn draft/ID thiếu, công khai suất đã bán và sơ đồ tĩnh', async () => {
    const result = await draft();
    expect((await request(app(null)).get(`/showtimes/${result.id}`)).status).toBe(404);
    expect((await request(app(null)).get(`/showtimes/${result.id}/seat-map`)).status).toBe(404);
    expect((await request(app(null)).get(`/showtimes/${randomUUID()}`)).status).toBe(404);
    await service.changeStatus(result.id, 'on_sale', manager());
    const detail = await request(app(null)).get(`/showtimes/${result.id}`);
    expect(detail.status).toBe(200);
    expect(s.showtimeDetailDto.safeParse(detail.body.data).success).toBe(true);
    const map = await request(app(null)).get(`/showtimes/${result.id}/seat-map`);
    expect(map.status).toBe(200);
    expect(s.seatMapDto.safeParse(map.body.data).success).toBe(true);
    expect(map.body.data.seats.find((seat) => seat.id === ids.double)).toMatchObject({ capacity: 2, seatType: 'double' });
    expect(map.body.data.seats[0]).not.toHaveProperty('status');
    await db('showtimes').where({ id: result.id }).update({ status: 'completed' });
    expect((await request(app(null)).get(`/showtimes/${result.id}`)).status).toBe(200);
    await db('movies').where({ id: ids.movie }).update({ is_active: false });
    expect((await request(app(null)).get(`/showtimes/${result.id}`)).status).toBe(404);
    expect((await request(app(null)).get(`/showtimes/${result.id}/seat-map`)).status).toBe(404);
  });
  it('helper trả snapshot đã chốt, từ chối draft/thiếu suất/quá giờ dù job chưa chạy', async () => {
    const result = await draft();
    const get = () => db.transaction((trx) => getBookableShowtime({ showtimeId: result.id, trx, now }));
    await expect(get()).rejects.toMatchObject({ code: 'SHOWTIME_NOT_BOOKABLE' });
    const live = await service.changeStatus(result.id, 'on_sale', admin);
    expect(await get()).toEqual(live);
    clock = result.startsAt;
    await expect(get()).rejects.toMatchObject({ code: 'SHOWTIME_NOT_BOOKABLE' });
    await expect(db.transaction((trx) => getBookableShowtime({ showtimeId: randomUUID(), trx, now })))
      .rejects.toMatchObject({ status: 404 });
  });
  it('helper từ chối snapshot thiếu giá', async () => {
    const result = await published();
    await db('showtime_prices').where({ showtime_id: result.id, seat_type: 'vip' }).del();
    await expect(db.transaction((trx) => getBookableShowtime({ showtimeId: result.id, trx, now })))
      .rejects.toMatchObject({ code: 'PRICE_RULE_MISSING' });
  });
  it('job chuyển nhiều bước sau downtime, không mở bán draft, chạy lại không đổi snapshot', async () => {
    const result = await published();
    const later = await draft({ startsAt: '2030-01-11T12:00:00Z' });
    clock = '2030-01-10T15:00:00Z';
    expect(await service.advanceDueShowtimes()).toBe(1);
    expect((await db('showtimes').where({ id: result.id }).first()).status).toBe('completed');
    expect((await db('showtimes').where({ id: later.id }).first()).status).toBe('draft');
    expect(await service.advanceDueShowtimes()).toBe(0);
    expect((await service.getShowtime(result.id)).seatPrices).toEqual(result.seatPrices);
  });
  it('job chuyển started tại startsAt rồi completed tại endsAt', async () => {
    const result = await published();
    clock = result.startsAt;
    expect(await service.advanceDueShowtimes()).toBe(1);
    expect((await service.getShowtime(result.id)).status).toBe('started');
    clock = result.endsAt;
    expect(await service.advanceDueShowtimes()).toBe(1);
    expect((await service.getShowtime(result.id)).status).toBe('completed');
  });
});

describe('B5 locks with B3/B4 and booking', () => {
  it('mở bán đợi cập nhật giá rồi chốt giá mới đã commit', async () => {
    const result = await draft();
    const blocker = await db.transaction();
    let pending;
    try {
      await blocker('price_rules').where({ seat_type: 'standard' }).forUpdate().first();
      pending = settled(service.changeStatus(result.id, 'on_sale', admin));
      await waitForWaiter(await pid(blocker));
      await blocker('price_rules').where({ seat_type: 'standard' }).update({ amount: 95000 });
      await blocker.commit();
      expect((await pending).value.seatPrices).toContainEqual({ seatType: 'standard', amount: 95000 });
    } finally { await blocker.rollback(); if (pending) await pending; }
  });
  it('mở bán chờ khóa phim và đọc lại active sau khi B4 ghi', async () => {
    const result = await draft();
    const blocker = await db.transaction();
    let pending;
    try {
      await blocker('movies').where({ id: ids.movie }).forUpdate().first();
      pending = settled(service.changeStatus(result.id, 'on_sale', admin));
      await waitForWaiter(await pid(blocker));
      await blocker('movies').where({ id: ids.movie }).update({ is_active: false });
      await blocker.commit();
      expect((await pending).error).toMatchObject({ status: 409 });
      await expectDraftWithoutPrices(result.id);
    } finally { await blocker.rollback(); if (pending) await pending; }
  });
  it('mở bán lấy giờ sau khi đợi khóa bảng giá, rollback nếu đã tới giờ chiếu', async () => {
    const result = await draft();
    const blocker = await db.transaction();
    let pending;
    try {
      await blocker('price_rules').where({ seat_type: 'standard' }).forUpdate().first();
      pending = settled(service.changeStatus(result.id, 'on_sale', admin));
      await waitForWaiter(await pid(blocker));
      clock = result.startsAt;
      await blocker.commit();
      expect((await pending).error).toMatchObject({ code: 'INVALID_SHOWTIME_TRANSITION' });
      await expectDraftWithoutPrices(result.id);
    } finally { await blocker.rollback(); if (pending) await pending; }
  });
  it('B3 thay sơ đồ giữ khóa phòng; mở bán sau đó dùng sơ đồ đã commit', async () => {
    const result = await draft();
    const blocker = await db.transaction();
    let pending;
    try {
      await blocker('rooms').where({ id: ids.room }).forUpdate().first();
      pending = settled(service.changeStatus(result.id, 'on_sale', admin));
      await waitForWaiter(await pid(blocker));
      await blocker('seats').where({ room_id: ids.room }).del();
      await blocker.commit();
      expect((await pending).error).toMatchObject({ code: 'SEAT_MAP_EMPTY' });
      await expectDraftWithoutPrices(result.id);
    } finally { await blocker.rollback(); if (pending) await pending; }
  });
  it('helper lấy giờ sau khi chờ khóa suất', async () => {
    const result = await published();
    const blocker = await db.transaction();
    let pending;
    try {
      await blocker('showtimes').where({ id: result.id }).forUpdate().first();
      pending = settled(db.transaction((trx) => getBookableShowtime({ showtimeId: result.id, trx, now })));
      await waitForWaiter(await pid(blocker));
      clock = result.startsAt;
      await blocker.commit();
      expect((await pending).error).toMatchObject({ code: 'SHOWTIME_NOT_BOOKABLE' });
    } finally { await blocker.rollback(); if (pending) await pending; }
  });
  it('helper giữ khóa chia sẻ đến hết transaction; job bỏ qua rồi bắt kịp lượt sau', async () => {
    const result = await published();
    const booking = await db.transaction();
    try {
      await getBookableShowtime({ showtimeId: result.id, trx: booking, now });
      clock = result.startsAt;
      expect(await service.advanceDueShowtimes()).toBe(0);
      expect((await service.getShowtime(result.id)).status).toBe('on_sale');
      await booking.commit();
      expect(await service.advanceDueShowtimes()).toBe(1);
      expect((await service.getShowtime(result.id)).status).toBe('started');
    } finally { await booking.rollback(); }
  });
  it('chuyển trạng thái phải đợi transaction booking kết thúc', async () => {
    const result = await published();
    const booking = await db.transaction();
    let pending;
    try {
      await getBookableShowtime({ showtimeId: result.id, trx: booking, now });
      clock = result.startsAt;
      pending = settled(service.changeStatus(result.id, 'started', admin));
      await waitForWaiter(await pid(booking));
      expect((await db('showtimes').where({ id: result.id }).first()).status).toBe('on_sale');
      await booking.commit();
      expect((await pending).value.status).toBe('started');
    } finally { await booking.rollback(); if (pending) await pending; }
  });
});
