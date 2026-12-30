import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createCatalogRouter } from '../../src/modules/catalog/router.js';
import { createCatalogService, getActiveCombos } from '../../src/modules/catalog/service.js';
import * as s from '../../src/modules/catalog/schemas.js';

const schema = `tv2_b4_${randomUUID().replaceAll('-', '')}`;
let adminDb;
let db;
let schemaCreated = false;
let ids;
const movieInput = {
  title: 'Movie', synopsis: 'Synopsis', durationMinutes: 120, releaseDate: '2030-01-01',
  posterUrl: 'https://example.com/poster.jpg',
};
const comboInput = {
  name: 'Combo', description: 'Popcorn and drinks', imageUrl: 'https://example.com/combo.jpg', price: 65000,
};

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv2_b4_[a-f0-9]{32}$/.test(schema)) {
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
  ids = Object.fromEntries(['cinema', 'otherCinema', 'room', 'genre', 'otherGenre', 'movie', 'hiddenMovie',
    'combo', 'hiddenCombo', 'price', 'otherPrice', 'showtime'].map((key) => [key, randomUUID()]));
  await db.transaction(async (trx) => {
    for (const table of ['showtime_prices', 'showtimes', 'seats', 'room_formats', 'price_rules',
      'movie_genres', 'rooms', 'movies', 'genres', 'combos', 'cinemas']) await trx(table).del();
    await trx('cinemas').insert([
      { id: ids.cinema, name: 'Cinema', city: 'City', address: 'Address' },
      { id: ids.otherCinema, name: 'Other', city: 'Other', address: 'Other', is_active: false },
    ]);
    await trx('genres').insert([{ id: ids.genre, name: 'Adventure' }, { id: ids.otherGenre, name: 'Drama' }]);
    await trx('movies').insert([
      { id: ids.movie, title: movieInput.title, synopsis: movieInput.synopsis, duration_minutes: 120,
        release_date: movieInput.releaseDate, poster_url: movieInput.posterUrl },
      { id: ids.hiddenMovie, title: 'Hidden', synopsis: 'Hidden', duration_minutes: 90,
        release_date: '2031-01-01', poster_url: movieInput.posterUrl, is_active: false },
    ]);
    await trx('movie_genres').insert([
      { movie_id: ids.movie, genre_id: ids.genre }, { movie_id: ids.hiddenMovie, genre_id: ids.otherGenre },
    ]);
    await trx('combos').insert([
      { id: ids.combo, name: comboInput.name, description: comboInput.description, image_url: comboInput.imageUrl, price: comboInput.price },
      { id: ids.hiddenCombo, name: 'Hidden', description: 'Hidden', image_url: comboInput.imageUrl, price: 45000, is_active: false },
    ]);
    await trx('price_rules').insert([
      { id: ids.price, cinema_id: ids.cinema, format: '2D', seat_type: 'standard', amount: 90000 },
      { id: ids.otherPrice, cinema_id: ids.otherCinema, format: '3D', seat_type: 'vip', amount: 110000, is_active: false },
    ]);
    await trx('rooms').insert({ id: ids.room, cinema_id: ids.cinema, name: 'Room' });
    await trx('room_formats').insert({ room_id: ids.room, format: '2D' });
  });
});

// Auth fixture chỉ ở test; server thật cần middleware TV1 xác minh JWT.
function app(role = 'admin') {
  return createApp({ routes: [
    ['/', (req, res, next) => { if (role) req.auth = { userId: randomUUID(), role }; next(); }],
    ['/', createCatalogRouter({ db })],
  ] });
}

function showtime(status = 'draft') {
  return db('showtimes').insert({
    id: ids.showtime, movie_id: ids.movie, room_id: ids.room, format: '2D', status,
    starts_at: '2030-01-01T12:00:00Z', ends_at: '2030-01-01T14:00:00Z',
  });
}

async function waitForLock(table) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const { rows } = await db.raw(`SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'
      AND query LIKE ? AND pid <> pg_backend_pid()`, [`%"${table}"%`]);
    if (rows.length) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Không quan sát được truy vấn chờ khóa ${table}`);
}

describe('B4 public reads and admin lists with PostgreSQL', () => {
  it.each([
    ['/genres', 'genre', s.genreDto], ['/movies', 'movie', s.movieListDto], ['/combos', 'combo', s.comboDto],
  ])('%s trả DTO và phân trang; chỉ phim/combo active', async (path, key, dto) => {
    const res = await request(app(null)).get(`${path}?pageSize=1`);
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(ids[key]);
    expect(dto.safeParse(res.body.data[0]).success).toBe(true);
    if (key === 'movie') {
      expect(res.body.data[0].synopsis).toBe(movieInput.synopsis);
    }
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 1, total: path === '/genres' ? 2 : 1,
      totalPages: path === '/genres' ? 2 : 1 });
    expect((await request(app(null)).get(`${path}?page=99`)).body.data).toEqual([]);
    expect((await request(app(null)).get(`${path}?sort=invalid`)).status).toBe(400);
  });
  it('chi tiết public giữ đúng ngày, trailer null và genres; inactive/thiếu trả 404', async () => {
    const res = await request(app(null)).get(`/movies/${ids.movie}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: ids.movie, ...movieInput,
      genres: [{ id: ids.genre, name: 'Adventure' }], trailerUrl: null });
    expect(s.movieDto.safeParse(res.body.data).success).toBe(true);
    for (const id of [ids.hiddenMovie, randomUUID()]) {
      expect((await request(app(null)).get(`/movies/${id}`)).status).toBe(404);
    }
  });
  it.each([
    ['/admin/genres', s.genreDto], ['/admin/movies', s.adminMovieDto],
    ['/admin/price-rules', s.priceRuleDto], ['/admin/combos', s.adminComboDto],
  ])('%s trả tất cả dữ liệu đúng DTO', async (path, dto) => {
    const res = await request(app()).get(path);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(2);
    for (const row of res.body.data) expect(dto.safeParse(row).success).toBe(true);
    expect((await request(app()).get(`${path}?unknown=1`)).status).toBe(400);
  });
  it.each([['movies', 'hiddenMovie'], ['combos', 'hiddenCombo'], ['price-rules', 'otherPrice']])(
    'lọc inactive cho %s', async (resource, key) => {
      const res = await request(app()).get(`/admin/${resource}?isActive=false`);
      expect(res.status).toBe(200);
      expect(res.body.data.map((row) => row.id)).toEqual([ids[key]]);
    },
  );
  it('q tìm chuỗi con không phân biệt hoa thường, genreId dùng EXISTS không nhân bản phim', async () => {
    await db('movie_genres').insert({ movie_id: ids.movie, genre_id: ids.otherGenre });
    const res = await request(app(null)).get('/movies').query({ q: ' oVi ', genreId: ids.otherGenre });
    expect(res.status).toBe(200);
    expect(res.body.data.map((row) => row.id)).toEqual([ids.movie]);
    expect(res.body.data[0].genres).toHaveLength(2);
    expect(res.body.pagination.total).toBe(1);
    const empty = await request(app(null)).get('/movies').query({ q: 'Missing' });
    expect(empty.body.pagination).toMatchObject({ total: 0, totalPages: 0 });
  });
  it.each(['%', '_', '\\', "' OR 1=1 --"] )('q coi %s là ký tự thường và không chèn SQL', async (q) => {
    const empty = await request(app(null)).get('/movies').query({ q });
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual([]);
    await db('movies').where({ id: ids.movie }).update({ title: `Movie ${q}` });
    const match = await request(app(null)).get('/movies').query({ q });
    expect(match.body.data.map((row) => row.id)).toEqual([ids.movie]);
  });
  it('phim sort releaseDate/title và thêm id ổn định; thể loại được tải theo batch', async () => {
    await db('movies').where({ id: ids.hiddenMovie }).update({ is_active: true });
    expect((await request(app(null)).get('/movies')).body.data.map((r) => r.id)).toEqual([ids.hiddenMovie, ids.movie]);
    expect((await request(app(null)).get('/movies?sort=releaseDate:asc')).body.data.map((r) => r.id)).toEqual([ids.movie, ids.hiddenMovie]);
    await db('movies').where({ id: ids.hiddenMovie }).update({ title: 'Movie' });
    const queries = [];
    const listener = (query) => queries.push(query.sql);
    db.on('query', listener);
    let res;
    try { res = await request(app(null)).get('/movies?sort=title:desc'); }
    finally { db.off('query', listener); }
    expect(res.status).toBe(200);
    expect(res.body.data.map((r) => r.id)).toEqual([ids.movie, ids.hiddenMovie].sort());
    expect(queries.filter((sql) => /^select /i.test(sql)).length).toBeLessThanOrEqual(3);
  });
  it('lọc giá kết hợp rạp/format/loại ghế và sort combo theo price', async () => {
    const res = await request(app()).get('/admin/price-rules').query({
      cinemaId: ids.cinema, format: '2D', seatType: 'standard', isActive: 'true', sort: 'amount:desc',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.map((r) => r.id)).toEqual([ids.price]);
    expect((await request(app()).get('/admin/combos?sort=price:asc')).body.data.map((r) => r.id))
      .toEqual([ids.hiddenCombo, ids.combo]);
  });
});

describe('B4 CRUD and missing resources with PostgreSQL', () => {
  const resources = [
    ['genres', () => ({ name: ' New genre ' }), () => ({ name: 'Changed' }), s.genreDto],
    ['movies', () => ({ ...movieInput, genreIds: [ids.genre] }),
      () => ({ title: 'Changed', trailerUrl: 'http://example.com/trailer', genreIds: [ids.otherGenre] }), s.adminMovieDto],
    ['price-rules', () => ({ cinemaId: ids.cinema, format: 'IMAX', seatType: 'double', amount: 180000 }),
      () => ({ cinemaId: ids.otherCinema, format: '2D', seatType: 'vip', amount: 190000, isActive: false }), s.priceRuleDto],
    ['combos', () => ({ ...comboInput, name: ' New combo ' }), () => ({ price: 75000, isActive: false }), s.adminComboDto],
  ];
  it.each(resources)('POST/GET/PATCH/DELETE %s đầy đủ và mã trạng thái đúng', async (resource, body, patch, dto) => {
    const path = `/admin/${resource}`;
    const created = await request(app()).post(path).send(body());
    expect(created.status).toBe(201);
    expect(dto.safeParse(created.body.data).success).toBe(true);
    const id = created.body.data.id;
    expect((await request(app()).get(`${path}/${id}`)).body).toEqual(created.body);
    const updated = await request(app()).patch(`${path}/${id}`).send(patch());
    expect(updated.status).toBe(200);
    expect(dto.safeParse(updated.body.data).success).toBe(true);
    for (const [key, value] of Object.entries(patch())) {
      if (key === 'genreIds') expect(updated.body.data.genres.map((r) => r.id)).toEqual(value);
      else expect(updated.body.data[key]).toEqual(value);
    }
    const deleted = await request(app()).delete(`${path}/${id}`);
    expect(deleted.status).toBe(204);
    expect(deleted.text).toBe('');
    expect((await request(app()).get(`${path}/${id}`)).status).toBe(404);
    expect((await request(app()).post(path).send({ ...body(), extra: true })).status).toBe(400);
    expect((await request(app()).patch(`${path}/${id}`).send({})).status).toBe(400);
  });
  it.each(['genres', 'movies', 'price-rules', 'combos'])('%s thiếu trả 404 cho GET/PATCH/DELETE', async (resource) => {
    const patches = { genres: { name: 'New' }, movies: { title: 'New' }, 'price-rules': { amount: 1 }, combos: { price: 1 } };
    for (const method of ['get', 'patch', 'delete']) {
      const res = await request(app())[method](`/admin/${resource}/${randomUUID()}`)
        .send(method === 'patch' ? patches[resource] : undefined);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
  it('genre trùng trả 409; xóa genre đang dùng trả RESOURCE_IN_USE', async () => {
    for (const [method, path] of [['post', '/admin/genres'], ['patch', `/admin/genres/${ids.otherGenre}`]]) {
      const res = await request(app())[method](path).send({ name: ' Adventure ' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_RESOURCE');
    }
    const res = await request(app()).delete(`/admin/genres/${ids.genre}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('RESOURCE_IN_USE');
  });
  it('movie kiểm tra đủ genre trước khi ghi và chuẩn hóa UUID khi tạo quan hệ', async () => {
    const missing = randomUUID();
    const body = { ...movieInput, genreIds: [ids.genre, missing] };
    expect((await request(app()).post('/admin/movies').send(body)).status).toBe(404);
    expect((await db('movies').count('* AS total'))[0].total).toBe('2');
    expect((await request(app()).patch(`/admin/movies/${ids.movie}`).send({ genreIds: [missing] })).status).toBe(404);
    expect(await db('movie_genres').where({ movie_id: ids.movie }).pluck('genre_id')).toEqual([ids.genre]);
    const created = await request(app()).post('/admin/movies').send({ ...movieInput, genreIds: [ids.genre.toUpperCase()] });
    expect(created.status).toBe(201);
    expect(created.body.data.genres.map((g) => g.id)).toEqual([ids.genre]);
  });
  it('price rule trùng tổ hợp kể cả inactive; POST/PATCH rạp thiếu trả 404', async () => {
    const body = { cinemaId: ids.cinema, format: '2D', seatType: 'standard', amount: 95000, isActive: false };
    const duplicate = await request(app()).post('/admin/price-rules').send(body);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_RESOURCE');
    const changed = await request(app()).patch(`/admin/price-rules/${ids.otherPrice}`).send(body);
    expect(changed.status).toBe(409);
    expect((await db('price_rules').where({ id: ids.otherPrice }).first()).amount).toBe(110000);
    expect((await request(app()).post('/admin/price-rules').send({ ...body, cinemaId: randomUUID() })).status).toBe(404);
    expect((await request(app()).patch(`/admin/price-rules/${ids.price}`).send({ cinemaId: randomUUID() })).status).toBe(404);
  });
});

describe('B4 movie schedule guards and transaction rollback', () => {
  it.each(['draft', 'on_sale', 'started'])('chặn đổi thời lượng khi có suất %s', async (status) => {
    await showtime(status);
    const res = await request(app()).patch(`/admin/movies/${ids.movie}`).send({ durationMinutes: 90, title: 'Changed' });
    expect(res.status).toBe(409);
    expect((await db('movies').where({ id: ids.movie }).first()).title).toBe('Movie');
    expect((await request(app()).patch(`/admin/movies/${ids.movie}`).send({ durationMinutes: 120 })).status).toBe(200);
  });
  it.each(['on_sale', 'started'])('chặn tắt phim có suất %s', async (status) => {
    await showtime(status);
    expect((await request(app()).patch(`/admin/movies/${ids.movie}`).send({ isActive: false })).status).toBe(409);
    expect((await db('movies').where({ id: ids.movie }).first()).is_active).toBe(true);
  });
  it.each(['draft', 'completed'])('cho tắt phim chỉ có suất %s', async (status) => {
    await showtime(status);
    expect((await request(app()).patch(`/admin/movies/${ids.movie}`).send({ isActive: false })).status).toBe(200);
  });
  it('cho đổi thời lượng khi chỉ có suất completed, giữ endsAt lịch cũ', async () => {
    await showtime('completed');
    expect((await request(app()).patch(`/admin/movies/${ids.movie}`).send({ durationMinutes: 90 })).status).toBe(200);
    const row = await db('showtimes').where({ id: ids.showtime }).first();
    expect(row.ends_at.toISOString()).toBe('2030-01-01T14:00:00.000Z');
  });
  it.each(['draft', 'on_sale', 'completed'])('xóa phim có suất %s trả 409 và giữ liên kết thể loại', async (status) => {
    await showtime(status);
    expect((await request(app()).delete(`/admin/movies/${ids.movie}`)).status).toBe(409);
    expect(await db('movie_genres').where({ movie_id: ids.movie }).pluck('genre_id')).toEqual([ids.genre]);
  });
  it('lỗi sau khi thay genre rollback cả liên kết lẫn movie', async () => {
    await db.schema.alterTable('movies', (table) => table.check("title <> 'FAIL'", [], 'b4_movie_failure'));
    try {
      const res = await request(app()).patch(`/admin/movies/${ids.movie}`)
        .send({ title: 'FAIL', genreIds: [ids.otherGenre] });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra' } });
      expect(await db('movie_genres').where({ movie_id: ids.movie }).pluck('genre_id')).toEqual([ids.genre]);
      expect((await db('movies').where({ id: ids.movie }).first()).title).toBe('Movie');
    } finally { await db.schema.alterTable('movies', (table) => table.dropChecks('b4_movie_failure')); }
  });
  it('lỗi khi chèn genre rollback cả movie vừa tạo', async () => {
    const rejectedGenreId = randomUUID();
    await db('genres').insert({ id: rejectedGenreId, name: 'Failure fixture' });
    await db.schema.alterTable('movie_genres', (table) => table.check(
      db.raw('genre_id <> ?', [rejectedGenreId]).toString(), [], 'b4_link_failure',
    ));
    try {
      const res = await request(app()).post('/admin/movies').send({ ...movieInput, genreIds: [rejectedGenreId] });
      expect(res.status).toBe(500);
      expect((await db('movies').count('* AS total'))[0].total).toBe('2');
    } finally { await db.schema.alterTable('movie_genres', (table) => table.dropChecks('b4_link_failure')); }
  });
  it('FK ngoài catalog chặn xóa và rollback thao tác gỡ movie_genres', async () => {
    await db.schema.createTable('b4_movie_reference', (table) => table.uuid('movie_id').references('id').inTable('movies'));
    try {
      await db('b4_movie_reference').insert({ movie_id: ids.movie });
      expect((await request(app()).delete(`/admin/movies/${ids.movie}`)).status).toBe(409);
      expect(await db('movie_genres').where({ movie_id: ids.movie }).pluck('genre_id')).toEqual([ids.genre]);
    } finally { await db.schema.dropTable('b4_movie_reference'); }
  });
  it('sửa/xóa giá catalog không thay snapshot giá suất đã mở bán', async () => {
    await showtime('on_sale');
    await db('showtime_prices').insert({ showtime_id: ids.showtime, seat_type: 'standard', amount: 90000 });
    expect((await request(app()).patch(`/admin/price-rules/${ids.price}`).send({ amount: 150000, isActive: false })).status).toBe(200);
    expect((await request(app()).delete(`/admin/price-rules/${ids.price}`)).status).toBe(204);
    expect((await db('showtime_prices').where({ showtime_id: ids.showtime }).first()).amount).toBe(90000);
  });
  it('combo đã có FK từ booking không bị xóa', async () => {
    await db.schema.createTable('b4_booking_combo', (table) => table.uuid('combo_id').references('id').inTable('combos'));
    try {
      await db('b4_booking_combo').insert({ combo_id: ids.combo });
      expect((await request(app()).delete(`/admin/combos/${ids.combo}`)).status).toBe(409);
      expect(await db('combos').where({ id: ids.combo }).first()).toBeDefined();
    } finally { await db.schema.dropTable('b4_booking_combo'); }
  });
  it('đổi thời lượng chờ khóa phim rồi kiểm tra lại suất vừa tạo', async () => {
    const first = await db.transaction();
    let update;
    try {
      await first('movies').where({ id: ids.movie }).forShare().first();
      update = createCatalogService(db).updateMovie(ids.movie, { durationMinutes: 90 })
        .then(() => 'unexpected success', (error) => error.code);
      await waitForLock('movies');
      await first('showtimes').insert({
        id: ids.showtime, movie_id: ids.movie, room_id: ids.room, format: '2D', status: 'draft',
        starts_at: '2030-01-01T12:00:00Z', ends_at: '2030-01-01T14:00:00Z',
      });
      await first.commit();
      expect(await update).toBe('RESOURCE_IN_USE');
      expect((await db('movies').where({ id: ids.movie }).first()).duration_minutes).toBe(120);
    } finally {
      if (!first.isCompleted()) await first.rollback();
      if (update) await update;
    }
  });
});

describe('B4 getActiveCombos with PostgreSQL', () => {
  it('trả DTO public theo thứ tự input, chuẩn hóa UUID, mảng rỗng hợp lệ', async () => {
    await db('combos').where({ id: ids.hiddenCombo }).update({ is_active: true });
    await db.transaction(async (trx) => {
      expect(await getActiveCombos({ comboIds: [], trx })).toEqual([]);
      const rows = await getActiveCombos({ comboIds: [ids.hiddenCombo.toUpperCase(), ids.combo], trx });
      expect(rows.map((row) => row.id)).toEqual([ids.hiddenCombo, ids.combo]);
      for (const row of rows) expect(s.comboDto.safeParse(row).success).toBe(true);
    });
  });
  it.each(['inactive', 'missing', 'duplicate'])('từ chối combo %s, không bỏ qua một phần', async (type) => {
    const comboIds = type === 'inactive' ? [ids.combo, ids.hiddenCombo]
      : type === 'missing' ? [ids.combo, randomUUID()] : [ids.combo, ids.combo.toUpperCase()];
    await expect(db.transaction((trx) => getActiveCombos({ comboIds, trx })))
      .rejects.toMatchObject({ status: type === 'duplicate' ? 400 : 404 });
  });
  it('giữ khóa chia sẻ cho tới khi transaction booking kết thúc', async () => {
    const booking = await db.transaction();
    let update;
    try {
      const rows = await getActiveCombos({ comboIds: [ids.combo], trx: booking });
      expect(rows[0].price).toBe(65000);
      update = createCatalogService(db).updateCombo(ids.combo, { price: 75000, isActive: false });
      await waitForLock('combos');
      expect((await booking('combos').where({ id: ids.combo }).first()).price).toBe(65000);
      await booking.commit();
      expect(await update).toMatchObject({ price: 75000, isActive: false });
    } finally {
      if (!booking.isCompleted()) await booking.rollback();
      if (update) await update;
    }
  });
  it('helper chờ thao tác tắt combo và đọc lại active sau khi lấy khóa', async () => {
    const admin = await db.transaction();
    let lookup;
    try {
      await admin('combos').where({ id: ids.combo }).update({ is_active: false });
      lookup = db.transaction((trx) => getActiveCombos({ comboIds: [ids.combo], trx }))
        .then(() => 'unexpected success', (error) => error.code);
      await waitForLock('combos');
      await admin.commit();
      expect(await lookup).toBe('NOT_FOUND');
    } finally {
      if (!admin.isCompleted()) await admin.rollback();
      if (lookup) await lookup;
    }
  });
});
