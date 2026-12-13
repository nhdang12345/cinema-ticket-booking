import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import knexConfig from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { createCatalogRouter } from '../../src/modules/catalog/router.js';
import { createShowtimeRouter } from '../../src/modules/showtimes/router.js';
import { movieListDto, listDto as movieList } from '../../src/modules/catalog/schemas.js';
import { listDto as showtimeList } from '../../src/modules/showtimes/schemas.js';

const schema = `tv2_b6_${randomUUID().replaceAll('-', '')}`;
let adminDb;
let db;
let created = false;
let ids;
let clock;
const admin = { userId: randomUUID(), role: 'admin' };
const now = () => new Date(clock);

async function assertTestDatabase() {
  const { rows } = await adminDb.raw('SELECT current_database() AS name');
  if (rows[0].name !== 'cinema_test' || !/^tv2_b6_[a-f0-9]{32}$/.test(schema)) {
    throw new Error('Từ chối thao tác schema ngoài CSDL test');
  }
}

beforeAll(async () => {
  const config = knexConfig.test;
  adminDb = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  await assertTestDatabase();
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  created = true;
  db = knex({ ...config, searchPath: [schema], pool: { ...config.pool, min: 0, max: 1 },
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
  ids = Object.fromEntries(['cinema', 'otherCinema', 'hiddenCinema', 'room', 'otherRoom',
    'hiddenRoom', 'hiddenCinemaRoom', 'movie', 'otherMovie', 'hiddenMovie', 'genre']
    .map((key) => [key, randomUUID()]));
  clock = '2030-01-09T00:00:00Z';
  await db.transaction(async (trx) => {
    for (const table of ['showtime_prices', 'showtimes', 'seats', 'room_formats', 'price_rules',
      'movie_genres', 'rooms', 'movies', 'genres', 'combos', 'cinemas']) await trx(table).del();
    await trx('cinemas').insert([
      { id: ids.cinema, name: 'Cinema A', city: 'City', address: 'A', is_active: true },
      { id: ids.otherCinema, name: 'Cinema B', city: 'City', address: 'B', is_active: true },
      { id: ids.hiddenCinema, name: 'Hidden cinema', city: 'City', address: 'C', is_active: false },
    ]);
    await trx('rooms').insert([
      { id: ids.room, cinema_id: ids.cinema, name: 'Room A', is_active: true },
      { id: ids.otherRoom, cinema_id: ids.otherCinema, name: 'Room B', is_active: true },
      { id: ids.hiddenRoom, cinema_id: ids.cinema, name: 'Hidden room', is_active: false },
      { id: ids.hiddenCinemaRoom, cinema_id: ids.hiddenCinema, name: 'Room C', is_active: true },
    ]);
    for (const room_id of [ids.room, ids.otherRoom, ids.hiddenRoom, ids.hiddenCinemaRoom]) {
      await trx('room_formats').insert(['2D', '3D', 'IMAX'].map((format) => ({ room_id, format })));
    }
    await trx('movies').insert([
      { id: ids.movie, title: 'Movie', is_active: true },
      { id: ids.otherMovie, title: 'Other movie', is_active: true },
      { id: ids.hiddenMovie, title: 'Hidden movie', is_active: false },
    ].map((movie) => ({ ...movie, synopsis: 'Synopsis', duration_minutes: 120,
      release_date: '2030-01-01', poster_url: 'https://example.com/poster.jpg' })));
    await trx('genres').insert({ id: ids.genre, name: 'Adventure' });
    await trx('movie_genres').insert({ movie_id: ids.movie, genre_id: ids.genre });
  });
});

function app(auth, readNow = now) {
  // Auth fixture chỉ trong test, không thay cho tích hợp JWT của TV1.
  return createApp({ routes: [
    ['/', (req, res, next) => { req.auth = auth; next(); }],
    ['/', createCatalogRouter({ db, now: readNow })], ['/', createShowtimeRouter({ db, now: readNow })],
  ] });
}

async function showtime(patch = {}) {
  const row = { id: randomUUID(), movie_id: ids.movie, room_id: ids.room, format: '2D',
    starts_at: '2030-01-10T12:00:00Z', status: 'on_sale', ...patch };
  row.ends_at = new Date(new Date(row.starts_at).getTime() + 120 * 60000).toISOString();
  await db('showtimes').insert(row);
  return row.id;
}

async function list(path, query = {}, auth) {
  const response = await request(app(auth)).get(path).query(query);
  expect(response.status).toBe(200);
  expect(response.headers['x-request-id']).toBeTruthy();
  return response.body;
}

describe('B6 public showtime search', () => {
  it.each(['/showtimes', '/movies'])('count/rows dùng cùng một mốc giờ: %s', async (path) => {
    await showtime();
    const readNow = vi.fn().mockReturnValueOnce(new Date('2030-01-10T11:59:59Z'))
      .mockReturnValue(new Date('2030-01-10T12:00:00Z'));
    const response = await request(app(undefined, readNow)).get(path).query({ format: '2D' });
    expect(response.status).toBe(200);
    expect(readNow).toHaveBeenCalledTimes(1);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination.total).toBe(1);
  });
  it('chỉ liệt kê suất on_sale tương lai của tài nguyên active, giữ DTO B5', async () => {
    const id = await showtime();
    for (const status of ['draft', 'started', 'completed']) await showtime({ status });
    await showtime({ starts_at: clock });
    await showtime({ starts_at: '2030-01-08T12:00:00Z' });
    await showtime({ movie_id: ids.hiddenMovie });
    await showtime({ room_id: ids.hiddenRoom });
    await showtime({ room_id: ids.hiddenCinemaRoom });
    const body = await list('/showtimes');
    expect(showtimeList.safeParse(body).success).toBe(true);
    expect(body.data.map((row) => row.id)).toEqual([id]);
    expect(body.data[0]).not.toHaveProperty('seatPrices');
    expect(body.pagination.total).toBe(1);
  });
  it('loại on_sale tại đúng giờ bắt đầu dù job chưa chạy; chi tiết vẫn đọc được', async () => {
    const id = await showtime();
    clock = '2030-01-10T12:00:00Z';
    expect((await list('/showtimes')).data).toEqual([]);
    expect((await request(app()).get(`/showtimes/${id}`)).status).toBe(200);
    await db('showtimes').where({ id }).update({ status: 'completed' });
    expect((await request(app()).get(`/showtimes/${id}`)).status).toBe(200);
  });
  it('kết hợp movie/rạp/format/date/time, gồm đầu và bỏ cuối', async () => {
    const first = await showtime({ starts_at: '2030-01-10T11:00:00Z', format: '3D' });
    const second = await showtime({ starts_at: '2030-01-10T14:59:59Z', format: '3D' });
    await showtime({ starts_at: '2030-01-10T10:59:59Z', format: '3D' });
    await showtime({ starts_at: '2030-01-10T15:00:00Z', format: '3D' });
    await showtime({ format: '3D', room_id: ids.otherRoom });
    await showtime({ format: '3D', movie_id: ids.otherMovie });
    await showtime();
    const body = await list('/showtimes', { movieId: ids.movie, cinemaId: ids.cinema,
      format: '3D', date: '2030-01-10', timeFrom: '18:00', timeTo: '22:00' });
    expect(body.data.map((row) => row.id)).toEqual([first, second]);
    expect(body.pagination.total).toBe(2);
  });
  it.each([
    ['2030-01-10', '2030-01-09T17:00:00Z', '2030-01-10T17:00:00Z'],
    ['2030-12-31', '2030-12-30T17:00:00Z', '2030-12-31T17:00:00Z'],
    ['2032-02-29', '2032-02-28T17:00:00Z', '2032-02-29T17:00:00Z'],
  ])('lọc đúng biên ngày Việt Nam %s khi DB dùng timezone khác', async (date, start, end) => {
    const first = await showtime({ starts_at: start });
    const last = await showtime({ starts_at: new Date(new Date(end).getTime() - 1).toISOString() });
    await showtime({ starts_at: new Date(new Date(start).getTime() - 1).toISOString() });
    await showtime({ starts_at: end });
    await db.raw("SET TIME ZONE 'America/New_York'");
    try {
      const body = await list('/showtimes', { date });
      expect(body.data.map((row) => row.id)).toEqual([first, last]);
    } finally { await db.raw("SET TIME ZONE 'UTC'"); }
  });
  it('ngày đầu/cuối miền hợp lệ không gây lỗi SQL', async () => {
    expect((await list('/showtimes', { date: '0001-01-01' })).data).toEqual([]);
    expect((await list('/showtimes', { date: '9999-12-31' })).data).toEqual([]);
  });
  it('sort ổn định theo ID khi trùng giờ và phân trang đúng', async () => {
    const idsAtSameTime = [await showtime(), await showtime(), await showtime()].sort();
    const early = await showtime({ starts_at: '2030-01-10T11:00:00Z' });
    const page1 = await list('/showtimes', { sort: 'startsAt:desc', pageSize: '2' });
    const page2 = await list('/showtimes', { sort: 'startsAt:desc', pageSize: '2', page: '2' });
    expect([...page1.data, ...page2.data].map((row) => row.id)).toEqual([...idsAtSameTime, early]);
    expect(page1.pagination).toEqual({ page: 1, pageSize: 2, total: 4, totalPages: 2 });
    const beyond = await list('/showtimes', { page: '100' });
    expect(beyond.data).toEqual([]);
    expect(beyond.pagination.total).toBe(4);
    const empty = await list('/showtimes', { movieId: randomUUID() });
    expect(empty.pagination.totalPages).toBe(0);
    expect(empty.data).toEqual([]);
  });
  it('số query không tăng theo số suất và không tải giá từng dòng', async () => {
    await showtime();
    await showtime();
    const queries = [];
    const listener = ({ sql }) => queries.push(sql);
    db.on('query', listener);
    try {
      await list('/showtimes', { pageSize: '1' });
      const firstCount = queries.length;
      queries.length = 0;
      await list('/showtimes', { pageSize: '20' });
      expect(queries.length).toBe(firstCount);
      expect(queries.some((sql) => sql.includes('showtime_prices'))).toBe(false);
    } finally { db.off('query', listener); }
  });
});

describe('B6 movies filtered by the same bookable showtime', () => {
  it('không có filter suất giữ phim active chưa có lịch, autocomplete/genre cũ vẫn hoạt động', async () => {
    expect((await list('/movies')).data.map((row) => row.id).sort()).toEqual([ids.movie, ids.otherMovie].sort());
    const body = await list('/movies', { q: ' mOv ', genreId: ids.genre, pageSize: '8' });
    expect(movieList(movieListDto).safeParse(body).success).toBe(true);
    expect(body.data.map((row) => row.id)).toEqual([ids.movie]);
  });
  it('EXISTS giữ mỗi phim một lần và tổng/phân trang đúng dù nhiều suất khớp', async () => {
    await showtime();
    await showtime();
    const body = await list('/movies', { cinemaId: ids.cinema, genreId: ids.genre, q: 'Mov', pageSize: '1' });
    expect(body.data.map((row) => row.id)).toEqual([ids.movie]);
    expect(body.data[0].genres).toEqual([{ id: ids.genre, name: 'Adventure' }]);
    expect(body.pagination).toEqual({ page: 1, pageSize: 1, total: 1, totalPages: 1 });
    expect((await list('/movies', { cinemaId: ids.cinema, page: '2', pageSize: '1' })).data).toEqual([]);
  });
  it('không ghép điều kiện rạp/format từ các suất khác nhau', async () => {
    await showtime({ format: '2D' });
    await showtime({ room_id: ids.otherRoom, format: '3D' });
    const body = await list('/movies', { cinemaId: ids.cinema, format: '3D' });
    expect(body.data).toEqual([]);
    expect(body.pagination.totalPages).toBe(0);
  });
  it('mọi filter ngày/giờ phải khớp cùng suất còn bán', async () => {
    await showtime({ format: 'IMAX', starts_at: '2030-01-10T11:00:00Z' });
    const filters = { cinemaId: ids.cinema, format: 'IMAX', date: '2030-01-10',
      timeFrom: '18:00', timeTo: '22:00' };
    expect((await list('/movies', filters)).data.map((row) => row.id)).toEqual([ids.movie]);
    expect((await list('/movies', { ...filters, date: '2030-01-11' })).data).toEqual([]);
    expect((await list('/movies', { ...filters, timeFrom: '19:00' })).data).toEqual([]);
    clock = '2030-01-10T11:00:00Z';
    expect((await list('/movies', filters)).data).toEqual([]);
  });
  it.each([
    { status: 'draft' }, { status: 'started' }, { status: 'completed' },
    { room: 'hiddenRoom' }, { room: 'hiddenCinemaRoom' }, { movie: 'hiddenMovie' },
    { starts_at: '2030-01-08T12:00:00Z' },
  ])('không lấy phim chỉ có suất không công khai/còn bán: %j', async ({ room, movie, ...patch }) => {
    await showtime({ ...patch, ...(room ? { room_id: ids[room] } : {}), ...(movie ? { movie_id: ids[movie] } : {}) });
    expect((await list('/movies', { format: '2D' })).data).toEqual([]);
  });
  it.each(['%', '_', '\\', "' OR 1=1 --"])('q giữ ký tự thường và không trở thành injection: %s', async (q) => {
    await showtime();
    expect((await list('/movies', { q, format: '2D' })).data).toEqual([]);
    await db('movies').where({ id: ids.movie }).update({ title: `Literal ${q}` });
    expect((await list('/movies', { q, format: '2D' })).data.map((row) => row.id)).toEqual([ids.movie]);
  });
  it('giữ sort releaseDate/title và ID ổn định cùng filter suất', async () => {
    await db('movies').where({ id: ids.otherMovie }).update({ title: 'Movie' });
    await showtime();
    await showtime({ movie_id: ids.otherMovie });
    for (const sort of ['title:asc', 'title:desc', 'releaseDate:asc', 'releaseDate:desc']) {
      const first = await list('/movies', { format: '2D', sort, pageSize: '1' });
      const second = await list('/movies', { format: '2D', sort, pageSize: '1', page: '2' });
      expect([...first.data, ...second.data].map((row) => row.id)).toEqual([ids.movie, ids.otherMovie].sort());
    }
  });
  it('thể loại vẫn tải batch khi lọc theo suất', async () => {
    await showtime();
    await showtime({ movie_id: ids.otherMovie });
    const queries = [];
    const listener = ({ sql }) => queries.push(sql);
    db.on('query', listener);
    try {
      await list('/movies', { format: '2D', pageSize: '1' });
      const firstCount = queries.length;
      queries.length = 0;
      await list('/movies', { format: '2D', pageSize: '20' });
      expect(queries.length).toBe(firstCount);
      expect(queries.filter((sql) => sql.includes('movie_genres'))).toHaveLength(1);
    } finally { db.off('query', listener); }
  });
});

describe('B6 admin filters preserve cinema scope', () => {
  it('admin lọc lịch draft theo movie/format/date/time và các filter cũ', async () => {
    const id = await showtime({ status: 'draft', format: '3D' });
    await showtime({ status: 'draft', movie_id: ids.otherMovie, format: '3D' });
    const body = await list('/admin/showtimes', { movieId: ids.movie, cinemaId: ids.cinema,
      roomId: ids.room, status: 'draft', format: '3D', date: '2030-01-10', timeFrom: '18:00', timeTo: '22:00' }, admin);
    expect(body.data.map((row) => row.id)).toEqual([id]);
  });
  it('manager không vượt scope bằng các filter mới', async () => {
    const id = await showtime({ status: 'draft' });
    await showtime({ room_id: ids.otherRoom, status: 'draft' });
    const manager = { userId: randomUUID(), role: 'manager', cinemaId: ids.cinema };
    const query = { movieId: ids.movie, date: '2030-01-10', format: '2D' };
    expect((await list('/admin/showtimes', query, manager)).data.map((row) => row.id)).toEqual([id]);
    expect((await request(app(manager)).get('/admin/showtimes').query({ ...query, cinemaId: ids.otherCinema })).status).toBe(404);
    expect((await request(app(manager)).get('/admin/showtimes').query({ ...query, roomId: ids.otherRoom })).status).toBe(404);
  });
  it('thiếu auth 401, customer 403; admin movies vẫn từ chối filter lịch', async () => {
    expect((await request(app()).get('/admin/showtimes?format=2D')).status).toBe(401);
    expect((await request(app({ userId: randomUUID(), role: 'customer' })).get('/admin/showtimes?format=2D')).status).toBe(403);
    expect((await request(app(admin)).get('/admin/movies?date=2030-01-10')).status).toBe(400);
  });
});
