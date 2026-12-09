import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createCatalogRouter } from '../src/modules/catalog/router.js';
import * as s from '../src/modules/catalog/schemas.js';

const genreId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const movie = {
  title: 'Movie', synopsis: 'Synopsis', durationMinutes: 120, releaseDate: '2030-01-01',
  posterUrl: 'https://example.com/poster.jpg', genreIds: [genreId],
};
const priceRule = { cinemaId: randomUUID(), format: '2D', seatType: 'double', amount: 180000 };
const combo = { name: 'Combo', description: 'Popcorn and drinks', imageUrl: 'https://example.com/combo.jpg', price: 65000 };

describe('B4 genre schema', () => {
  it('trim tên và chỉ nhận field được phép', () => {
    expect(s.genreCreate.parse({ name: ' Adventure ' })).toEqual({ name: 'Adventure' });
    expect(s.genrePatch.parse({ name: 'Drama' })).toEqual({ name: 'Drama' });
  });
  it.each([{}, { name: '' }, { name: ' ' }, { name: 'x'.repeat(81) }, { name: 1 },
    { name: null }, { name: 'Name', isActive: true }, { name: 'Name', id: genreId },
  ])('từ chối genre sai: %j', (input) => {
    expect(s.genreCreate.safeParse(input).success).toBe(false);
  });
});

describe('B4 movie schema', () => {
  it('trim, chuẩn hóa UUID và mặc định active/trailer', () => {
    expect(s.movieCreate.parse({ ...movie, title: ' Movie ', genreIds: [genreId.toUpperCase()] }))
      .toEqual({ ...movie, isActive: true, trailerUrl: null });
    expect(s.moviePatch.parse({ trailerUrl: null })).toEqual({ trailerUrl: null });
  });
  it('chấp nhận ngày nhuận hợp lệ và thời lượng lớn nhất PostgreSQL', () => {
    expect(s.movieCreate.safeParse({ ...movie, releaseDate: '2032-02-29', durationMinutes: 2147483647 }).success).toBe(true);
  });
  it.each([
    { title: ' ' }, { title: 'x'.repeat(201) }, { synopsis: 'x'.repeat(5001) },
    { durationMinutes: 0 }, { durationMinutes: 1.5 }, { durationMinutes: '120' }, { durationMinutes: 2147483648 },
    { releaseDate: '2030-02-29' }, { releaseDate: '2030-04-31' }, { releaseDate: '2030-1-1' },
    { releaseDate: '0000-01-01' },
    { posterUrl: 'javascript:alert(1)' }, { posterUrl: 'ftp://example.com/a' },
    { posterUrl: `https://example.com/${'a'.repeat(2048)}` }, { trailerUrl: '' },
    { genreIds: [] }, { genreIds: [genreId, genreId.toUpperCase()] },
    { genreIds: ['bad-id'] }, { genreIds: Array.from({ length: 11 }, () => randomUUID()) },
    { isActive: 'false' }, { extra: true },
  ])('từ chối movie sai: %j', (fields) => {
    expect(s.movieCreate.safeParse({ ...movie, ...fields }).success).toBe(false);
  });
  it('PATCH giữ field bị bỏ qua, không tự thêm giá trị mặc định', () => {
    expect(s.moviePatch.parse({ title: ' New ' })).toEqual({ title: 'New' });
  });
});

describe('B4 price rule schema', () => {
  it('đặt active mặc định và nhận ba định dạng/loại ghế', () => {
    for (const format of ['2D', '3D', 'IMAX']) {
      for (const seatType of ['standard', 'vip', 'double']) {
        expect(s.priceRuleCreate.parse({ ...priceRule, format, seatType }))
          .toEqual({ ...priceRule, format, seatType, isActive: true });
      }
    }
  });
  it.each([
    { cinemaId: 'bad' }, { format: '4D' }, { seatType: 'normal' }, { amount: 0 }, { amount: -1 },
    { amount: 0.5 }, { amount: '90000' }, { amount: 2147483648 }, { isActive: 'true' }, { extra: true },
  ])('từ chối giá sai: %j', (fields) => {
    expect(s.priceRuleCreate.safeParse({ ...priceRule, ...fields }).success).toBe(false);
  });
});

describe('B4 combo schema', () => {
  it('trim và mặc định active', () => {
    expect(s.comboCreate.parse({ ...combo, name: ' Combo ' })).toEqual({ ...combo, isActive: true });
    expect(s.comboPatch.parse({ isActive: false })).toEqual({ isActive: false });
  });
  it.each([
    { name: ' ' }, { name: 'x'.repeat(101) }, { description: '' }, { description: 'x'.repeat(1001) },
    { imageUrl: 'data:image/png;base64,AA' }, { price: 0 }, { price: 1.5 }, { price: 2147483648 },
    { isActive: null }, { unknown: 1 },
  ])('từ chối combo sai: %j', (fields) => {
    expect(s.comboCreate.safeParse({ ...combo, ...fields }).success).toBe(false);
  });
});

describe('B4 queries and patches', () => {
  it.each([s.genrePatch, s.moviePatch, s.priceRulePatch, s.comboPatch])('từ chối PATCH rỗng/field lạ', (schema) => {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ id: randomUUID() }).success).toBe(false);
  });
  it('đọc query mặc định và boolean đúng kiểu', () => {
    expect(s.adminMovieQuery.parse({ isActive: 'false' })).toEqual({
      page: 1, pageSize: 20, sort: 'releaseDate:desc', isActive: false,
    });
    expect(s.priceRuleQuery.parse({ seatType: 'vip' }).sort).toBe('amount:asc');
  });
  it.each([
    { page: '0' }, { page: '1.5' }, { page: '-1' }, { page: '1e2' }, { pageSize: '101' },
    { page: ['1', '2'] }, { q: ['a', 'b'] }, { sort: 'title; DROP TABLE movies' },
    { isActive: '1' }, { genreId: 'bad' }, { cinemaId: genreId }, { date: '2030-01-01' },
    { q: 'x'.repeat(101) }, { q: ' ' }, { page: '999999999999999999999' },
  ])('admin từ chối query sai và filter lịch chỉ dành cho public: %j', (input) => {
    expect(s.adminMovieQuery.safeParse(input).success).toBe(false);
  });
  it('public không nhận filter active và sort phải thuộc danh sách cho phép', () => {
    expect(s.publicMovieQuery.safeParse({ isActive: 'true' }).success).toBe(false);
    expect(s.genreQuery.safeParse({ sort: 'price:asc' }).success).toBe(false);
    expect(s.publicComboQuery.safeParse({ sort: 'price:desc' }).success).toBe(true);
  });
});

describe('B4 authorization and validation before DB access', () => {
  const db = vi.fn(() => { throw new Error('Không được truy cập CSDL'); });
  const app = (auth) => createApp({ routes: [
    ['/', (req, res, next) => { req.auth = auth; next(); }],
    ['/', createCatalogRouter({ db })],
  ] });
  const routes = ['genres', 'movies', 'price-rules', 'combos'].flatMap((resource) => [
    ['get', `/admin/${resource}`], ['post', `/admin/${resource}`],
    ['get', `/admin/${resource}/${genreId}`], ['patch', `/admin/${resource}/${genreId}`],
    ['delete', `/admin/${resource}/${genreId}`],
  ]);
  it.each(routes)('%s %s kiểm tra auth trước validation và DB', async (method, path) => {
    const response = await request(app())[method](path).set('Authorization', 'Bearer fake')
      .set('x-role', 'admin').send({ role: 'admin' });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(db).not.toHaveBeenCalled();
  });
  it.each(['customer', 'staff', 'manager'])('không cho %s truy cập mọi route quản trị B4', async (role) => {
    for (const [method, path] of routes) {
      const response = await request(app({ userId: genreId, role, cinemaId: genreId }))[method](path);
      expect(response.status).toBe(403);
    }
    expect(db).not.toHaveBeenCalled();
  });
  it('auth thiếu userId không đủ quyền', async () => {
    expect((await request(app({ role: 'admin' })).get('/admin/movies')).status).toBe(401);
  });
  it.each([
    ['get', '/movies?page=1&page=2'], ['get', '/movies?sort=price:desc'], ['get', '/movies/not-uuid'],
    ['get', `/movies/${genreId}?q=test`], ['get', '/combos?isActive=false'],
    ['get', '/genres?unknown=1'], ['post', '/admin/movies'],
    ['patch', `/admin/combos/${genreId}`], ['post', '/admin/genres?unknown=1'],
  ])('%s %s validation sai dừng trước DB', async (method, path) => {
    const res = await request(app({ userId: genreId, role: 'admin' }))[method](path).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db).not.toHaveBeenCalled();
  });
});
