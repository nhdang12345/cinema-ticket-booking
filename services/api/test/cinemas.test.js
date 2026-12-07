import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createCinemaRouter } from '../src/modules/cinemas/router.js';
import * as s from '../src/modules/cinemas/schemas.js';

const cinema = { name: 'Cinema', city: 'City', address: 'Address' };
const room = { cinemaId: randomUUID(), name: 'Room', formats: ['2D'] };
const seat = { label: 'A1', rowIndex: 0, columnIndex: 0, seatType: 'standard' };

describe('cinemas schemas', () => {
  it('trim chuỗi và đặt mặc định active', () => {
    expect(s.cinemaCreate.parse({ ...cinema, name: ' Cinema ' })).toEqual({ ...cinema, isActive: true });
  });
  it.each([
    {}, { ...cinema, name: ' ' }, { ...cinema, city: 'x'.repeat(101) },
    { ...cinema, address: 'x'.repeat(301) }, { ...cinema, isActive: 'true' }, { ...cinema, id: randomUUID() },
  ])('từ chối body rạp sai: %j', (input) => {
    expect(s.cinemaCreate.safeParse(input).success).toBe(false);
  });
  it.each([{}, { cinemaId: randomUUID() }, { name: '' }])('từ chối patch sai: %j', (input) => {
    expect(s.roomPatch.safeParse(input).success).toBe(false);
  });
  it.each([[], ['2D', '2D'], ['4D']])('từ chối formats sai: %j', (formats) => {
    expect(s.roomCreate.safeParse({ ...room, formats }).success).toBe(false);
  });
  it.each([
    { ...seat, rowIndex: -1 }, { ...seat, columnIndex: 50 }, { ...seat, rowIndex: 0.5 },
    { ...seat, seatType: 'unknown' }, { ...seat, capacity: 2 }, { ...seat, label: 'x'.repeat(21) },
  ])('từ chối ghế sai: %j', (input) => {
    expect(s.seatMapInput.safeParse({ seats: [input] }).success).toBe(false);
  });
  it('từ chối nhãn trùng sau trim, vị trí trùng và quá 500 ghế', () => {
    for (const seats of [
      [seat, { ...seat, label: ' A1 ', columnIndex: 1 }],
      [seat, { ...seat, label: 'A2' }], Array(501).fill(seat),
    ]) expect(s.seatMapInput.safeParse({ seats }).success).toBe(false);
  });
  it('cho phép phòng trống và patch từng field', () => {
    expect(s.seatMapInput.parse({ seats: [] })).toEqual({ seats: [] });
    expect(s.cinemaPatch.parse({ isActive: false })).toEqual({ isActive: false });
  });
  it.each([
    { page: '0' }, { page: '-1' }, { page: '1.5' }, { pageSize: '101' },
    { page: ['1', '2'] }, { sort: 'name; DROP TABLE rooms' }, { unknown: 'value' },
    { isActive: '1' }, { page: '99999999999999999999' },
  ])('từ chối query sai: %j', (query) => {
    expect(s.adminCinemaQuery.safeParse(query).success).toBe(false);
  });
  it('parse phân trang, sort và boolean đúng kiểu', () => {
    expect(s.adminCinemaQuery.parse({ isActive: 'false' })).toEqual({
      page: 1, pageSize: 20, sort: 'name:asc', isActive: false,
    });
  });
});

describe('cinemas authorization before DB access', () => {
  const db = vi.fn(() => { throw new Error('Không được truy cập CSDL'); });
  const app = (auth) => createApp({ routes: [
    ['/', (req, res, next) => { req.auth = auth; next(); }],
    ['/', createCinemaRouter({ db })],
  ] });

  it('không chấp nhận bearer token hay role header chưa được TV1 xác minh', async () => {
    const res = await request(app()).post('/admin/cinemas')
      .set('Authorization', 'Bearer fake').set('x-role', 'admin').send(cinema);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(db).not.toHaveBeenCalled();
  });
  it.each(['customer', 'staff', 'manager'])('từ chối %s ghi rạp', async (role) => {
    const res = await request(app({ userId: randomUUID(), role, cinemaId: room.cinemaId }))
      .post('/admin/cinemas').send(cinema);
    expect(res.status).toBe(403);
    expect(db).not.toHaveBeenCalled();
  });
  it('manager thiếu phạm vi rạp bị từ chối', async () => {
    const res = await request(app({ userId: randomUUID(), role: 'manager' })).get('/admin/rooms');
    expect(res.status).toBe(403);
    expect(db).not.toHaveBeenCalled();
  });
  it('admin nhận lỗi validation trước DB', async () => {
    const res = await request(app({ userId: randomUUID(), role: 'admin' }))
      .patch('/admin/rooms/not-uuid').send({ name: 'Name' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db).not.toHaveBeenCalled();
  });
  it.each([
    ['get', '/admin/cinemas'], ['post', '/admin/cinemas'],
    ['get', `/admin/cinemas/${room.cinemaId}`], ['patch', `/admin/cinemas/${room.cinemaId}`],
    ['delete', `/admin/cinemas/${room.cinemaId}`], ['get', '/admin/rooms'], ['post', '/admin/rooms'],
    ['get', `/admin/rooms/${room.cinemaId}`], ['patch', `/admin/rooms/${room.cinemaId}`],
    ['delete', `/admin/rooms/${room.cinemaId}`],
    ['get', `/admin/rooms/${room.cinemaId}/seat-map`], ['put', `/admin/rooms/${room.cinemaId}/seat-map`],
  ])('%s %s yêu cầu xác thực trước validation/DB', async (method, url) => {
    const res = await request(app())[method](url).send({});
    expect(res.status).toBe(401);
    expect(db).not.toHaveBeenCalled();
  });
});
