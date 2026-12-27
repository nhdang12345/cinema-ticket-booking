import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/utils/errors.js';
import { createBookingManageRouter } from '../src/modules/bookings/manage-router.js';

const id = randomUUID();
const credentials = { bookingCode: '7K3M9QXA2B', email: 'a@example.com' };
const auth = (role, cinemaId = null) => ({ userId: randomUUID(), role, cinemaId });

// db là hàm giả: mọi test ở đây phải bị chặn trước khi chạm CSDL.
function setup(identity, options = {}) {
  const db = Object.assign(vi.fn(), { transaction: vi.fn(), raw: vi.fn() });
  const authenticate = vi.fn((req, res, next) => {
    if (!identity) return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu token xác thực'));
    req.auth = identity;
    next();
  });
  const app = createApp({ routes: [
    ['/api/admin', authenticate],
    ['/api', createBookingManageRouter({ db, authenticate, ...options })],
  ] });
  const untouched = () => {
    for (const fn of [db, db.transaction, db.raw]) expect(fn).not.toHaveBeenCalled();
  };
  return { app, authenticate, untouched };
}
const limited = () => vi.fn((req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'x' } }));

describe('D7 đầu vào', () => {
  it.each(['/api/bookings/lookup', '/api/bookings/cancel'])('%s từ chối body hoặc query sai', async (path) => {
    const { app, authenticate, untouched } = setup();
    for (const body of [
      {}, { bookingCode: credentials.bookingCode }, { email: credentials.email },
      { ...credentials, bookingCode: 'ABC' }, { ...credentials, bookingCode: 'ILOU000000' },
      { ...credentials, email: 'sai' }, { ...credentials, extra: 1 },
    ]) {
      const res = await request(app).post(path).send(body).expect('Cache-Control', 'no-store').expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    await request(app).post(`${path}?email=a@example.com`).send(credentials).expect(400);
    expect(authenticate).not.toHaveBeenCalled();
    untouched();
  });

  it.each([
    ['get', '/api/me/bookings?page=0'], ['get', '/api/me/bookings?pageSize=101'],
    ['get', '/api/me/bookings?status=issued'], ['get', '/api/me/bookings?sort=id'], ['get', '/api/me/bookings?userId=1'],
    ['get', '/api/me/bookings/bad'], ['post', '/api/me/bookings/bad/cancel'],
  ])('%s %s trả 400', async (method, path) => {
    const { app, untouched } = setup(auth('customer'));
    await request(app)[method](path).expect('Cache-Control', 'no-store').expect(400);
    untouched();
  });

  it('hủy đơn của tôi không nhận dữ liệu trong body', async () => {
    const { app, untouched } = setup(auth('customer'));
    await request(app).post(`/api/me/bookings/${id}/cancel`).send({ reason: 'x' }).expect(400);
    untouched();
  });

  it.each([
    ['get', '/api/admin/bookings?cinemaId=bad'], ['get', '/api/admin/check-in/showtimes?cinemaId=x'],
    ['get', '/api/admin/showtimes/bad/attendees'], ['get', `/api/admin/showtimes/${id}/attendees?status=void`],
    ['post', '/api/admin/showtimes/bad/check-ins'], ['post', `/api/admin/showtimes/${id}/check-ins`],
  ])('admin %s %s trả 400', async (method, path) => {
    const { app, untouched } = setup(auth('admin'));
    await request(app)[method](path).expect('Cache-Control', 'no-store').expect(400);
    untouched();
  });

  it.each(['ngắn', 'a'.repeat(42), 'a'.repeat(44), `${'a'.repeat(42)}+`])('mã QR sai dạng trả 400: %s', async (qrToken) => {
    const { app, untouched } = setup(auth('admin'));
    await request(app).post(`/api/admin/showtimes/${id}/check-ins`).send({ qrToken }).expect(400);
    untouched();
  });
});

describe('D7 phân quyền trước khi đọc dữ liệu', () => {
  const customerRoutes = [['get', '/api/me/bookings'], ['get', `/api/me/bookings/${id}`], ['post', `/api/me/bookings/${id}/cancel`]];
  const checkerRoutes = [
    ['get', '/api/admin/check-in/showtimes'], ['get', `/api/admin/showtimes/${id}/attendees`],
    ['post', `/api/admin/showtimes/${id}/check-ins`],
  ];
  const cinemaId = randomUUID();

  it.each([...customerRoutes, ['get', '/api/admin/bookings'], ...checkerRoutes])('%s %s cần đăng nhập', async (method, path) => {
    const { app, untouched } = setup();
    await request(app)[method](path).expect(401);
    untouched();
  });
  it.each(customerRoutes)('%s %s chỉ dành cho customer', async (method, path) => {
    for (const role of ['staff', 'manager', 'admin']) {
      const { app, untouched } = setup(auth(role, cinemaId));
      await request(app)[method](path).expect('Cache-Control', 'no-store').expect(403);
      untouched();
    }
  });
  it.each(checkerRoutes)('%s %s từ chối customer và tài khoản chưa gán rạp', async (method, path) => {
    for (const identity of [auth('customer'), auth('staff'), auth('manager')]) {
      const { app, untouched } = setup(identity);
      await request(app)[method](path).expect('Cache-Control', 'no-store').expect(403);
      untouched();
    }
  });
  it('danh sách đơn từ chối customer, staff và manager chưa gán rạp', async () => {
    for (const identity of [auth('customer'), auth('staff', cinemaId), auth('manager')]) {
      const { app, untouched } = setup(identity);
      await request(app).get('/api/admin/bookings').expect('Cache-Control', 'no-store').expect(403);
      untouched();
    }
  });
});

describe('D7 giới hạn tần suất', () => {
  it('lookupLimiter chặn cả tra cứu và hủy của khách vãng lai', async () => {
    const lookupLimiter = limited();
    const { app, untouched } = setup(undefined, { lookupLimiter });
    await request(app).post('/api/bookings/lookup').send(credentials).expect(429);
    await request(app).post('/api/bookings/cancel').send(credentials).expect(429);
    expect(lookupLimiter).toHaveBeenCalledTimes(2);
    untouched();
  });
  it('checkInLimiter chỉ chặn soát vé, sau khi kiểm tra quyền', async () => {
    const checkInLimiter = limited();
    const path = `/api/admin/showtimes/${id}/check-ins`;
    await request(setup(auth('customer'), { checkInLimiter }).app).post(path).expect(403);
    expect(checkInLimiter).not.toHaveBeenCalled();
    const { app, untouched } = setup(auth('admin'), { checkInLimiter });
    await request(app).get(`/api/admin/showtimes/${id}/attendees?page=0`).expect(400);
    await request(app).post(path).send({ qrToken: 'a'.repeat(43) }).expect(429);
    untouched();
  });
});
