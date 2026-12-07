import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createCinemaRouter } from '../../src/modules/cinemas/router.js';
import { createCinemaService } from '../../src/modules/cinemas/service.js';

const schema = `tv2_b3_${randomUUID().replaceAll('-', '')}`;
let adminDb;
let db;
let schemaCreated = false;
let ids;
const cinemaInput = { name: 'Cinema', city: 'City', address: 'Address' };
const seat = { label: 'A1', rowIndex: 0, columnIndex: 0, seatType: 'double' };

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv2_b3_[a-f0-9]{32}$/.test(schema)) {
    throw new Error('Từ chối thao tác schema ngoài CSDL test');
  }
}

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase();
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  schemaCreated = true;
  db = knex({
    ...config, searchPath: [schema], pool: { ...config.pool, min: 0, max: 3 },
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
          await assertTestDatabase();
          await adminDb.raw('DROP SCHEMA ?? CASCADE', [schema]);
        }
      } finally { await adminDb.destroy(); }
    }
  }
});

beforeEach(async () => {
  ids = Object.fromEntries(['cinema', 'otherCinema', 'room', 'otherRoom', 'movie', 'seat', 'showtime']
    .map((key) => [key, randomUUID()]));
  await db.transaction(async (trx) => {
    for (const table of ['showtime_prices', 'showtimes', 'seats', 'room_formats', 'price_rules', 'rooms', 'movies', 'cinemas']) {
      await trx(table).del();
    }
    await trx('cinemas').insert([
      { id: ids.cinema, ...cinemaInput },
      { id: ids.otherCinema, name: 'Hidden', city: 'Other', address: 'Other', is_active: false },
    ]);
    await trx('rooms').insert([
      { id: ids.room, cinema_id: ids.cinema, name: 'Room' },
      { id: ids.otherRoom, cinema_id: ids.otherCinema, name: 'Other' },
    ]);
    await trx('room_formats').insert([
      { room_id: ids.room, format: '2D' }, { room_id: ids.otherRoom, format: '2D' },
    ]);
    await trx('seats').insert({
      id: ids.seat, room_id: ids.room, label: 'Old', row_index: 1, column_index: 1, seat_type: 'standard',
    });
    await trx('movies').insert({
      id: ids.movie, title: 'Movie', synopsis: 'Synopsis', duration_minutes: 120,
      release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg',
    });
  });
});

// Chỉ fixture test mới gắn req.auth. Server không có cơ chế giả lập role/token.
function app(role = 'admin', options = {}) {
  return createApp({ routes: [
    ['/', (req, res, next) => {
      if (role) req.auth = { userId: randomUUID(), role, cinemaId: options.cinemaId ?? ids.cinema };
      next();
    }],
    ['/', createCinemaRouter({ db: options.db ?? db })],
  ] });
}

function showtime(status = 'draft') {
  return db('showtimes').insert({
    id: ids.showtime, movie_id: ids.movie, room_id: ids.room, format: '2D', status,
    starts_at: '2030-01-01T12:00:00Z', ends_at: '2030-01-01T14:00:00Z',
  });
}

describe('B3 cinemas API with PostgreSQL', () => {
  it('public chỉ liệt kê active, phân trang, DTO không lộ cột DB', async () => {
    const res = await request(app(null)).get('/cinemas?pageSize=1&city=City');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [{ id: ids.cinema, ...cinemaInput }],
      pagination: { page: 1, pageSize: 1, total: 1, totalPages: 1 },
    });
    expect(res.headers['x-request-id']).toBeDefined();
    const detail = await request(app(null)).get(`/cinemas/${ids.cinema}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toEqual(res.body.data[0]);
  });
  it('public 404 cho inactive hoặc thiếu; trang vượt cuối và không có kết quả trả []', async () => {
    for (const id of [ids.otherCinema, randomUUID()]) {
      expect((await request(app(null)).get(`/cinemas/${id}`)).status).toBe(404);
    }
    expect((await request(app(null)).get('/cinemas?page=2')).body.data).toEqual([]);
    expect((await request(app(null)).get('/cinemas?city=Missing')).body.pagination.totalPages).toBe(0);
  });
  it('city chứa SQL được coi là dữ liệu và sort thêm id để thứ tự ổn định', async () => {
    const injected = await request(app(null)).get('/cinemas').query({ city: "City' OR 1=1 --" });
    expect(injected.status).toBe(200);
    expect(injected.body.data).toEqual([]);
    const id = randomUUID();
    await db('cinemas').insert({ id, ...cinemaInput });
    const res = await request(app(null)).get('/cinemas?sort=name:desc');
    expect(res.status).toBe(200);
    expect(res.body.data.map((r) => r.id)).toEqual([ids.cinema, id].sort());
  });
  it('admin lọc inactive; POST, GET, PATCH, DELETE rạp trống', async () => {
    const inactive = await request(app()).get('/admin/cinemas?isActive=false');
    expect(inactive.status).toBe(200);
    expect(inactive.body.data.map((r) => r.id)).toEqual([ids.otherCinema]);
    const created = await request(app()).post('/admin/cinemas').send({ ...cinemaInput, name: ' New ' });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect(created.body.data).toEqual({ id, ...cinemaInput, name: 'New', isActive: true });
    expect((await request(app()).get(`/admin/cinemas/${id}`)).body).toEqual(created.body);
    const changed = await request(app()).patch(`/admin/cinemas/${id}`).send({ city: 'Updated' });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toEqual({ ...created.body.data, city: 'Updated' });
    expect((await request(app()).delete(`/admin/cinemas/${id}`)).status).toBe(204);
    expect((await request(app()).get(`/admin/cinemas/${id}`)).status).toBe(404);
  });
  it.each(['get', 'patch', 'delete'])('%s rạp thiếu trả 404', async (method) => {
    const res = await request(app())[method](`/admin/cinemas/${randomUUID()}`).send({ name: 'Name' });
    expect(res.status).toBe(404);
  });
  it('chặn xóa rạp có phòng bằng 409 và che lỗi PostgreSQL', async () => {
    const res = await request(app()).delete(`/admin/cinemas/${ids.cinema}`);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'RESOURCE_IN_USE', message: 'Tài nguyên đang được sử dụng' } });
  });
  it.each(['on_sale', 'started'])('không tắt rạp khi có suất %s', async (status) => {
    await showtime(status);
    const res = await request(app()).patch(`/admin/cinemas/${ids.cinema}`).send({ isActive: false });
    expect(res.status).toBe(409);
    expect((await db('cinemas').where({ id: ids.cinema }).first()).is_active).toBe(true);
  });
  it.each(['draft', 'completed'])('cho tắt rạp khi chỉ có suất %s', async (status) => {
    await showtime(status);
    expect((await request(app()).patch(`/admin/cinemas/${ids.cinema}`).send({ isActive: false })).status).toBe(200);
  });
  it.each(['/cinemas?page=0', '/cinemas?pageSize=101', '/cinemas?sort=invalid', '/cinemas?page=1&page=2', '/cinemas?foo=bar', '/cinemas/not-uuid'])('validation 400: %s', async (url) => {
    const res = await request(app(null)).get(url);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('B3 rooms and seat maps API with PostgreSQL', () => {
  it('CRUD phòng với formats và xóa ghế con trong transaction', async () => {
    const created = await request(app()).post('/admin/rooms').send({
      cinemaId: ids.cinema, name: 'New', formats: ['3D', '2D'],
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect(created.body.data.formats).toEqual(['2D', '3D']);
    expect((await request(app()).get(`/admin/rooms/${id}`)).body).toEqual(created.body);
    const changed = await request(app()).patch(`/admin/rooms/${id}`).send({ name: 'Changed', formats: ['IMAX'] });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toEqual({ ...created.body.data, name: 'Changed', formats: ['IMAX'] });
    expect((await request(app()).put(`/admin/rooms/${id}/seat-map`).send({ seats: [seat] })).status).toBe(200);
    expect((await request(app()).delete(`/admin/rooms/${id}`)).status).toBe(204);
    expect(await db('seats').where({ room_id: id })).toEqual([]);
    expect(await db('room_formats').where({ room_id: id })).toEqual([]);
  });
  it('GET danh sách có phân trang, lọc rạp và active', async () => {
    const res = await request(app()).get(`/admin/rooms?cinemaId=${ids.cinema}&isActive=true&pageSize=1`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([{
      id: ids.room, cinemaId: ids.cinema, name: 'Room', formats: ['2D'], isActive: true,
    }]);
    expect(res.body.pagination.total).toBe(1);
    expect((await request(app()).get('/admin/rooms?pageSize=101')).status).toBe(400);
  });
  it('manager chỉ đọc phòng trong rạp; ngoài phạm vi trả 404', async () => {
    const own = await request(app('manager')).get(`/admin/rooms/${ids.room}`);
    expect(own.status).toBe(200);
    expect((await request(app('manager')).get('/admin/rooms')).body.data.map((r) => r.id)).toEqual([ids.room]);
    expect((await request(app('manager')).get(`/admin/rooms/${ids.otherRoom}`)).status).toBe(404);
    expect((await request(app('manager')).get(`/admin/rooms?cinemaId=${ids.otherCinema}`)).status).toBe(404);
    expect((await request(app('manager')).patch(`/admin/rooms/${ids.room}`).send({ name: 'Name' })).status).toBe(403);
    expect((await request(app('manager')).get(`/admin/rooms/${ids.room}/seat-map`)).status).toBe(403);
    expect((await request(app('manager')).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [] })).status).toBe(403);
  });
  it('manager lọc rạp bằng UUID khác hoa/thường vẫn đọc được phòng đúng phạm vi', async () => {
    // UUID cố định chứa chữ để ca kiểm tra không phụ thuộc kết quả randomUUID().
    const cinemaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await db('cinemas').insert({ id: cinemaId, ...cinemaInput });
    const roomId = randomUUID();
    await db('rooms').insert({ id: roomId, cinema_id: cinemaId, name: 'Case test' });
    for (const [authId, filterId] of [
      [cinemaId, cinemaId.toUpperCase()],
      [cinemaId.toUpperCase(), cinemaId],
    ]) {
      const res = await request(app('manager', { cinemaId: authId }))
        .get('/admin/rooms').query({ cinemaId: filterId });
      expect(res.status).toBe(200);
      expect(res.body.data.map((r) => r.id)).toEqual([roomId]);
    }
  });
  it('room POST lỗi FK, tên trùng và field lạ', async () => {
    const body = { cinemaId: ids.cinema, name: 'Room', formats: ['2D'] };
    expect((await request(app()).post('/admin/rooms').send(body)).body.error.code).toBe('DUPLICATE_RESOURCE');
    expect((await request(app()).post('/admin/rooms').send({ ...body, cinemaId: randomUUID() })).status).toBe(404);
    expect((await request(app()).post('/admin/rooms').send({ ...body, unknown: 1 })).status).toBe(400);
    expect((await request(app()).patch(`/admin/rooms/${ids.room}`).send({ cinemaId: ids.otherCinema })).status).toBe(400);
  });
  it.each(['get', 'patch', 'delete', 'put'])('%s phòng/sơ đồ thiếu trả 404', async (method) => {
    const url = `/admin/rooms/${randomUUID()}${method === 'put' ? '/seat-map' : ''}`;
    const res = await request(app())[method](url).send(method === 'put' ? { seats: [] } : { name: 'Name' });
    expect(res.status).toBe(404);
  });
  it('PATCH tên trùng trả 409', async () => {
    await db('rooms').insert({ id: randomUUID(), cinema_id: ids.cinema, name: 'Existing' });
    const res = await request(app()).patch(`/admin/rooms/${ids.room}`).send({ name: 'Existing' });
    expect(res.status).toBe(409);
  });
  it.each(['on_sale', 'started'])('chặn tắt phòng có suất %s', async (status) => {
    await showtime(status);
    expect((await request(app()).patch(`/admin/rooms/${ids.room}`).send({ isActive: false })).status).toBe(409);
  });
  it.each(['draft', 'on_sale', 'completed'])('không xóa phòng/bỏ format đang có suất %s', async (status) => {
    await showtime(status);
    expect((await request(app()).delete(`/admin/rooms/${ids.room}`)).status).toBe(409);
    const res = await request(app()).patch(`/admin/rooms/${ids.room}`).send({ name: 'Changed', formats: ['3D'] });
    expect(res.status).toBe(409);
    expect((await db('rooms').where({ id: ids.room }).first()).name).toBe('Room');
    expect(await db('room_formats').where({ room_id: ids.room }).pluck('format')).toEqual(['2D']);
    expect(await db('seats').where({ id: ids.seat }).first()).toBeDefined();
  });
  it('thay sơ đồ khi draft, capacity suy ra, đọc ổn định, cho phép sơ đồ trống', async () => {
    await showtime();
    const res = await request(app()).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [seat] });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.roomId).toBe(ids.room);
    expect(data.seats).toHaveLength(1);
    expect(data.seats[0]).toEqual({ ...seat, id: expect.any(String), roomId: ids.room, capacity: 2 });
    expect(data.seats[0].id).not.toBe(ids.seat);
    expect((await request(app()).get(`/admin/rooms/${ids.room}/seat-map`)).body.data).toEqual(data);
    expect((await request(app()).get(`/admin/rooms/${randomUUID()}/seat-map`)).status).toBe(404);
    expect((await request(app()).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [] })).body.data.seats).toEqual([]);
  });
  it.each(['on_sale', 'started', 'completed'])('giữ nguyên ID ghế khi phòng có suất %s', async (status) => {
    await showtime(status);
    const res = await request(app()).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [seat] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SEAT_MAP_LOCKED');
    expect(await db('seats').where({ room_id: ids.room }).pluck('id')).toEqual([ids.seat]);
  });
  it('sơ đồ sai không thay đổi dữ liệu', async () => {
    const res = await request(app()).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [seat, seat] });
    expect(res.status).toBe(400);
    expect(await db('seats').where({ room_id: ids.room }).pluck('id')).toEqual([ids.seat]);
  });
  it('FK tới ghế chặn xóa phòng và rollback toàn bộ', async () => {
    await db.schema.createTable('b3_ticket_fixture', (table) => {
      table.uuid('seat_id').references('id').inTable('seats');
    });
    try {
      await db('b3_ticket_fixture').insert({ seat_id: ids.seat });
      const res = await request(app()).delete(`/admin/rooms/${ids.room}`);
      expect(res.status).toBe(409);
      expect(await db('rooms').where({ id: ids.room }).first()).toBeDefined();
      expect(await db('seats').where({ id: ids.seat }).first()).toBeDefined();
    } finally { await db.schema.dropTable('b3_ticket_fixture'); }
  });
  it('rollback sơ đồ nếu lỗi xuất hiện sau khi xóa ghế cũ', async () => {
    await db.schema.alterTable('seats', (table) => {
      table.check("label <> 'A1'", [], 'b3_failure_check');
    });
    try {
      const res = await request(app()).put(`/admin/rooms/${ids.room}/seat-map`).send({ seats: [seat] });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra' } });
      expect(await db('seats').where({ room_id: ids.room }).pluck('id')).toEqual([ids.seat]);
    } finally { await db.schema.alterTable('seats', (table) => table.dropChecks('b3_failure_check')); }
  });
  it('thay sơ đồ chờ khóa phòng, đọc lại trạng thái rồi từ chối khi vừa mở bán', async () => {
    await showtime();
    const first = await db.transaction();
    let replacement;
    try {
      await first('rooms').where({ id: ids.room }).forUpdate().first();
      replacement = createCinemaService(db).replaceSeatMap(ids.room, { seats: [seat] })
        .then(() => 'unexpected success', (error) => error.code);
      // Connection độc lập phải thực sự chờ khóa trước khi tiến trình thứ nhất mở bán.
      let waiting = false;
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const { rows } = await db.raw(`SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND query LIKE '%rooms%' AND pid <> pg_backend_pid()`);
        if (rows.length) { waiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
      await first('showtimes').where({ id: ids.showtime }).update({ status: 'on_sale' });
      await first.commit();
      expect(await replacement).toBe('SEAT_MAP_LOCKED');
      expect(await db('seats').where({ room_id: ids.room }).pluck('id')).toEqual([ids.seat]);
    } finally {
      if (!first.isCompleted()) await first.rollback();
      if (replacement) await replacement;
    }
  });
});
