import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createShowtimeRouter } from '../src/modules/showtimes/router.js';
import { getBookableShowtime } from '../src/modules/showtimes/service.js';
import { assertTransition, calculateEndsAt, scheduledStatus } from '../src/modules/showtimes/rules.js';
import * as s from '../src/modules/showtimes/schemas.js';

const input = {
  movieId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', roomId: randomUUID(), format: '2D',
  startsAt: '2030-01-10T19:00:00+07:00',
};
const row = { status: 'on_sale', starts_at: '2030-01-10T12:00:00Z', ends_at: '2030-01-10T14:00:00Z' };

describe('B5 input schemas', () => {
  it('chuẩn hóa UUID và thời điểm UTC', () => {
    expect(s.showtimeCreate.parse({ ...input, movieId: input.movieId.toUpperCase() }))
      .toEqual({ ...input, startsAt: '2030-01-10T12:00:00.000Z' });
  });
  it('chuẩn hóa phần giây nhỏ hơn mili giây trước khi ghi lịch', () => {
    expect(s.showtimeCreate.parse({ ...input, startsAt: '2030-01-10T12:00:00.123456Z' }).startsAt)
      .toBe('2030-01-10T12:00:00.123Z');
  });
  it.each([
    { movieId: 'bad' }, { roomId: null }, { format: '4D' }, { status: 'on_sale' }, { endsAt: row.ends_at },
    { startsAt: '2030-02-29T12:00:00Z' }, { startsAt: '2030-01-10T12:00:00' },
    { startsAt: '0000-01-01T12:00:00Z' }, { startsAt: '0001-01-01T00:00:00+07:00' },
    { startsAt: '9999-12-31T23:59:59-07:00' }, { startsAt: 123 },
  ])('từ chối dữ liệu sai hoặc field do server tính: %j', (patch) => {
    expect(s.showtimeCreate.safeParse({ ...input, ...patch }).success).toBe(false);
  });
  it('PATCH không có mặc định và không nhận body rỗng/field lạ', () => {
    expect(s.showtimePatch.parse({ format: '3D' })).toEqual({ format: '3D' });
    expect(s.showtimePatch.safeParse({}).success).toBe(false);
    expect(s.showtimePatch.safeParse({ cinemaId: randomUUID() }).success).toBe(false);
    expect(s.statusPatch.safeParse({ status: 'cancelled' }).success).toBe(false);
  });
  it('query cơ bản có phân trang và sort whitelist', () => {
    expect(s.adminQuery.parse({})).toEqual({ page: 1, pageSize: 20, sort: 'startsAt:asc' });
    expect(s.adminQuery.parse({ pageSize: '100', status: 'draft' }).pageSize).toBe(100);
  });
  it.each([
    { page: '0' }, { page: '1.5' }, { pageSize: '101' }, { pageSize: ['1', '2'] },
    { sort: 'id:asc' }, { sort: 'startsAt:desc;drop table showtimes' },
    { date: '2030-02-29' }, { movieId: 'bad' }, { format: '4D' }, { unknown: 'x' },
  ])('từ chối query sai: %j', (query) => {
    expect(s.adminQuery.safeParse(query).success).toBe(false);
  });
});

describe('B5 scheduling rules', () => {
  it('tính giờ kết thúc qua ngày và không phụ thuộc timezone máy', () => {
    expect(calculateEndsAt('2030-01-10T23:30:00+07:00', 120).toISOString())
      .toBe('2030-01-10T18:30:00.000Z');
  });
  it.each([0, -1, 1.5, '120', Number.NaN])('từ chối thời lượng sai: %s', (duration) => {
    expect(() => calculateEndsAt(row.starts_at, duration)).toThrow();
  });
  it('từ chối giờ kết thúc vượt phạm vi DTO', () => {
    expect(() => calculateEndsAt('9999-12-31T23:00:00Z', 120)).toThrow();
  });
  it('chuyển trạng thái tại đúng biên giờ và bắt kịp sau downtime', () => {
    expect(scheduledStatus(row, new Date('2030-01-10T11:59:59Z'))).toBe('on_sale');
    expect(scheduledStatus(row, new Date(row.starts_at))).toBe('started');
    expect(scheduledStatus(row, new Date(row.ends_at))).toBe('completed');
    expect(scheduledStatus({ ...row, status: 'started' }, new Date(row.ends_at))).toBe('completed');
    expect(scheduledStatus({ ...row, status: 'draft' }, new Date('2031-01-01T00:00:00Z'))).toBe('draft');
  });
  it('chuyển thủ công đúng một bước, đúng giờ; cùng trạng thái là no-op', () => {
    expect(() => assertTransition({ ...row, status: 'draft' }, 'on_sale', new Date('2030-01-10T11:00:00Z'))).not.toThrow();
    expect(() => assertTransition(row, 'started', new Date(row.starts_at))).not.toThrow();
    expect(() => assertTransition({ ...row, status: 'started' }, 'completed', new Date(row.ends_at))).not.toThrow();
    expect(() => assertTransition(row, 'on_sale', new Date(row.ends_at))).not.toThrow();
  });
  it.each([
    [{ ...row, status: 'draft' }, 'completed', '2030-01-10T15:00:00Z'],
    [{ ...row, status: 'draft' }, 'on_sale', row.starts_at],
    [row, 'started', '2030-01-10T11:59:59Z'],
    [row, 'draft', '2030-01-10T11:00:00Z'],
    [row, 'completed', '2030-01-10T15:00:00Z'],
    [{ ...row, status: 'started' }, 'completed', '2030-01-10T13:59:59Z'],
  ])('từ chối bước nhảy/lùi hoặc sai giờ', (current, target, time) => {
    expect(() => assertTransition(current, target, new Date(time))).toThrow(expect.objectContaining({
      status: 409, code: 'INVALID_SHOWTIME_TRANSITION',
    }));
  });
});

describe('B5 HTTP guards before DB', () => {
  const db = vi.fn(() => { throw new Error('Không được truy vấn DB'); });
  function app(auth) {
    return createApp({ routes: [
      ['/', (req, res, next) => { req.auth = auth; next(); }],
      ['/', createShowtimeRouter({ db })],
    ] });
  }
  it.each(['get', 'post', 'patch', 'delete'])('thiếu auth nhận 401: %s', async (method) => {
    const path = ['patch', 'delete'].includes(method) ? `/admin/showtimes/${randomUUID()}` : '/admin/showtimes';
    expect((await request(app())[method](path).send({})).status).toBe(401);
    expect(db).not.toHaveBeenCalled();
  });
  it.each(['customer', 'staff', 'unknown'])('vai trò không được phép nhận 403: %s', async (role) => {
    expect((await request(app({ userId: randomUUID(), role })).get('/admin/showtimes')).status).toBe(403);
  });
  it('manager chưa có rạp nhận 403', async () => {
    expect((await request(app({ userId: randomUUID(), role: 'manager' })).get('/admin/showtimes')).status).toBe(403);
  });
  it('admin gặp params/body/query sai nhận 400', async () => {
    const admin = app({ userId: randomUUID(), role: 'admin' });
    expect((await request(admin).get('/admin/showtimes?status=draft&status=on_sale')).status).toBe(400);
    expect((await request(admin).post('/admin/showtimes').send({ ...input, extra: true })).status).toBe(400);
    expect((await request(admin).patch(`/admin/showtimes/${randomUUID()}`).send({})).status).toBe(400);
    expect((await request(admin).patch(`/admin/showtimes/${randomUUID()}/status`).send({ status: 'bad' })).status).toBe(400);
    expect((await request(admin).get('/showtimes/not-a-uuid')).status).toBe(400);
    expect((await request(admin).get(`/showtimes/${randomUUID()}/seat-map?extra=1`)).status).toBe(400);
  });
  it('danh sách public kiểm chứng query trước khi truy vấn DB', async () => {
    expect((await request(app()).get('/showtimes?status=draft')).status).toBe(400);
    expect(db).not.toHaveBeenCalled();
  });
  it('helper booking bắt buộc dùng transaction và clock callback', async () => {
    await expect(getBookableShowtime({ showtimeId: randomUUID(), trx: db })).rejects.toMatchObject({ status: 400 });
    const trx = Object.assign(vi.fn(), { isTransaction: true });
    await expect(getBookableShowtime({ showtimeId: 'bad', trx })).rejects.toMatchObject({ status: 400 });
    await expect(getBookableShowtime({ showtimeId: randomUUID(), trx, now: new Date() })).rejects.toMatchObject({ status: 400 });
    expect(trx).not.toHaveBeenCalled();
  });
});
