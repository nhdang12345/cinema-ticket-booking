import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createCatalogRouter } from '../src/modules/catalog/router.js';
import { publicMovieQuery, adminMovieQuery } from '../src/modules/catalog/schemas.js';
import { createShowtimeRouter } from '../src/modules/showtimes/router.js';
import { publicQuery, adminQuery } from '../src/modules/showtimes/schemas.js';
import { readClock } from '../src/modules/showtimes/filters.js';

const cinemaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const filters = { cinemaId, date: '2030-01-10', format: '2D', timeFrom: '18:00', timeTo: '22:00' };

describe.each([publicMovieQuery, publicQuery, adminQuery])('B6 schedule query schema', (schema) => {
  it('nhận filter kết hợp và chuẩn hóa UUID', () => {
    expect(schema.parse({ ...filters, cinemaId: cinemaId.toUpperCase() })).toMatchObject(filters);
  });
  it.each(['0001-01-01', '9999-12-31', '2032-02-29'])('nhận ngày hợp lệ: %s', (date) => {
    expect(schema.safeParse({ date }).success).toBe(true);
  });
  it('chỉ gửi date hoặc format không bắt buộc khung giờ', () => {
    expect(schema.safeParse({ date: filters.date }).success).toBe(true);
    expect(schema.safeParse({ format: 'IMAX' }).success).toBe(true);
  });
  it.each([
    { date: '2030-02-29' }, { date: '2032-02-30' }, { date: '0000-01-01' },
    { date: '2030-1-10' }, { date: ['2030-01-10', '2030-01-11'] },
    { timeFrom: '18:00', timeTo: '22:00' }, { date: filters.date, timeFrom: '18:00' },
    { date: filters.date, timeTo: '22:00' },
    { ...filters, timeFrom: '22:00' }, { ...filters, timeFrom: '23:00' },
    { ...filters, timeTo: '24:00' }, { ...filters, timeFrom: '8:00' },
    { ...filters, timeFrom: '18:60' }, { ...filters, timeFrom: '18:00:00' },
    { ...filters, timeFrom: ['18:00', '19:00'] },
    { format: '4D' }, { format: ['2D', '3D'] }, { cinemaId: 'bad' },
    { unknown: 'x' }, { page: '0' }, { pageSize: '101' }, { page: ['1', '2'] },
    { sort: 'startsAt:asc; DROP TABLE movies' },
  ])('từ chối query sai: %j', (input) => {
    expect(schema.safeParse(input).success).toBe(false);
  });
});

describe('B6 public/admin query boundaries', () => {
  it.each(Object.entries(filters))('admin movies không nhận %s', (key, value) => {
    expect(adminMovieQuery.safeParse({ [key]: value }).success).toBe(false);
  });
  it.each(['status', 'roomId', 'isActive'])('public showtimes không nhận %s', (key) => {
    expect(publicQuery.safeParse({ [key]: randomUUID() }).success).toBe(false);
  });
  it('query suất nhận movieId và query admin giữ status/roomId', () => {
    const movieId = randomUUID();
    expect(publicQuery.parse({ movieId }).movieId).toBe(movieId);
    expect(adminQuery.parse({ ...filters, movieId, status: 'draft', roomId: randomUUID() }).status).toBe('draft');
  });
  it.each([
    '/showtimes?date=2030-02-29', '/showtimes?format=2D&format=3D',
    '/movies?date=2030-01-10&timeFrom=18:00', '/movies?timeFrom=18:00&timeTo=22:00',
    '/movies?cinemaId=bad', '/movies?sort=title:asc;DROP', '/showtimes?movieId=bad',
  ])('HTTP 400 trước khi gọi DB: %s', async (path) => {
    const db = vi.fn(() => { throw new Error('Không được truy vấn DB'); });
    const app = createApp({ routes: [
      ['/', createCatalogRouter({ db })], ['/', createShowtimeRouter({ db })],
    ] });
    const response = await request(app).get(path);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(db).not.toHaveBeenCalled();
  });
});

describe('B6 shared reference clock', () => {
  it('dùng callback để test mà không đọc DB', async () => {
    const now = vi.fn(() => new Date('2030-01-10T10:00:00Z'));
    expect(await readClock({}, now)).toEqual(new Date('2030-01-10T10:00:00Z'));
    expect(now).toHaveBeenCalledTimes(1);
  });
  it('production đọc đồng hồ PostgreSQL', async () => {
    const raw = vi.fn().mockResolvedValue({ rows: [{ now: '2030-01-10T10:00:00Z' }] });
    expect(await readClock({ raw })).toEqual(new Date('2030-01-10T10:00:00Z'));
    expect(raw).toHaveBeenCalledWith('SELECT clock_timestamp() AS now');
  });
  it('từ chối clock sai', async () => {
    await expect(readClock({}, () => 'bad')).rejects.toThrow('Đồng hồ server không hợp lệ');
  });
});
