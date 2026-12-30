import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { jwtVerify } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createServiceClients } from '../src/modules/bookings/clients.js';
import { startBookingWorker } from '../src/modules/bookings/jobs.js';
import { createBookingRouter } from '../src/modules/bookings/router.js';

const holdToken = 'a'.repeat(43);
const validBody = {
  holdId: randomUUID(), combos: [], contact: { fullName: 'Khách A', email: 'khach@example.com' },
};

function setup(auth) {
  const db = Object.assign(vi.fn(), { transaction: vi.fn(), raw: vi.fn() });
  const authenticate = vi.fn((req, res, next) => { req.auth = auth; next(); });
  const paymentClient = { createSession: vi.fn() };
  const app = createApp({ routes: [['/', createBookingRouter({ db, authenticate, paymentClient })]] });
  const expectUntouched = () => {
    expect(db).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expect(paymentClient.createSession).not.toHaveBeenCalled();
  };
  return { app, authenticate, expectUntouched };
}
const create = (app) => request(app).post('/bookings');
const pay = (app, id = randomUUID()) => request(app).post(`/bookings/${id}/payment-sessions`);

describe('D6 đầu vào tạo đơn', () => {
  it.each([undefined, 'ngắn', `${holdToken}a`])('cần X-Hold-Token đúng dạng: %s', async (value) => {
    const { app, expectUntouched } = setup();
    const req = create(app).set('Idempotency-Key', randomUUID()).send(validBody);
    if (value) req.set('X-Hold-Token', encodeURIComponent(value));
    const res = await req.expect('Cache-Control', 'no-store').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expectUntouched();
  });

  it.each([undefined, 'not-a-uuid'])('cần Idempotency-Key là UUID: %s', async (key) => {
    const { app, expectUntouched } = setup();
    const req = create(app).set('X-Hold-Token', holdToken).send(validBody);
    if (key) req.set('Idempotency-Key', key);
    const res = await req.expect(400);
    expect(res.body.error.details[0].field).toBe('Idempotency-Key');
    expectUntouched();
  });

  const comboId = randomUUID();
  it.each([
    ['rỗng', {}],
    ['trường lạ', { ...validBody, totalAmount: 1 }],
    ['holdId sai', { ...validBody, holdId: 'x' }],
    ['thiếu email', { ...validBody, contact: { fullName: 'A' } }],
    ['số điện thoại sai', { ...validBody, contact: { ...validBody.contact, phone: 'abc' } }],
    ['số lượng 0', { ...validBody, combos: [{ comboId, quantity: 0 }] }],
    ['số lượng 11', { ...validBody, combos: [{ comboId, quantity: 11 }] }],
    ['combo trùng', { ...validBody, combos: [comboId, comboId.toUpperCase()].map((id) => ({ comboId: id, quantity: 1 })) }],
  ])('từ chối body trước khi chạm CSDL: %s', async (_name, body) => {
    const { app, expectUntouched } = setup();
    const res = await create(app).set('X-Hold-Token', holdToken).set('Idempotency-Key', randomUUID()).send(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expectUntouched();
  });

  it('từ chối query lạ', async () => {
    const { app, expectUntouched } = setup();
    await request(app).post('/bookings?x=1').set('X-Hold-Token', holdToken)
      .set('Idempotency-Key', randomUUID()).send(validBody).expect(400);
    expectUntouched();
  });

  it.each(['staff', 'manager', 'admin'])('vai trò %s không được đặt vé hay thanh toán', async (role) => {
    const { app, expectUntouched } = setup({ userId: randomUUID(), role });
    for (const req of [create(app).send(validBody), pay(app)]) {
      const res = await req.set('Authorization', 'Bearer x').set('X-Hold-Token', holdToken)
        .set('Idempotency-Key', randomUUID()).expect(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expectUntouched();
  });
});

describe('D6 đầu vào phiên thanh toán', () => {
  it('cần JWT hoặc X-Hold-Token', async () => {
    const { app, authenticate, expectUntouched } = setup();
    await pay(app).expect('Cache-Control', 'no-store').expect(401);
    await pay(app).set('X-Hold-Token', 'x').expect(401);
    expect(authenticate).not.toHaveBeenCalled();
    expectUntouched();
  });

  it('từ chối ID sai và body có dữ liệu', async () => {
    const { app, expectUntouched } = setup();
    await pay(app, 'x').set('X-Hold-Token', holdToken).expect(400);
    await pay(app).set('X-Hold-Token', holdToken).send({ amount: 1 }).expect(400);
    expectUntouched();
  });
});

describe('D6 client gọi service khác', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const paymentKey = 'example-payment-key';
  const notificationKey = 'example-notification-key';
  const bookingId = randomUUID();
  const paymentId = randomUUID();
  const expiresAt = '2030-01-10T10:10:00.000Z';
  const session = { paymentId, checkoutUrl: 'https://payment.example.com/checkout', expiresAt };
  let server;
  let config;
  let received;
  let reply;
  let logger;
  let clients;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        received.push({ method: req.method, url: req.url, headers: req.headers, body: JSON.parse(Buffer.concat(chunks)) });
        res.writeHead(reply.status, { 'Content-Type': 'application/json', ...reply.headers });
        res.end(JSON.stringify(reply.body ?? {}));
      });
    });
    await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    const url = `http://127.0.0.1:${server.address().port}`;
    config = {
      PAYMENT_SERVICE_URL: url, NOTIFICATION_SERVICE_URL: url, PAYMENT_API_KEY: paymentKey,
      NOTIFICATION_API_KEY: notificationKey, SERVICE_AUTH_PRIVATE_KEY: privateKey,
    };
  });
  afterAll(() => new Promise((resolve) => { server.close(resolve); }));
  beforeEach(() => {
    received = [];
    logger = { warn: vi.fn() };
    clients = createServiceClients({ config, logger });
  });

  async function expectRequest({ url, apiKey, audience, scope, key, body }) {
    expect(received).toHaveLength(1);
    const [req] = received;
    expect(req).toMatchObject({ method: 'POST', url, body });
    expect(req.headers).toMatchObject({ 'x-service-api-key': apiKey, 'idempotency-key': key });
    const { payload } = await jwtVerify(req.headers.authorization.slice(7), publicKey, {
      algorithms: ['EdDSA'], audience, issuer: 'cinema-core',
    });
    expect(payload.scope).toBe(scope);
    expect(payload.exp - payload.iat).toBe(60);
  }

  it('tạo phiên thanh toán', async () => {
    reply = { status: 201, body: { data: session } };
    expect(await clients.payment.createSession({ bookingId, amount: 90000, expiresAt })).toEqual(session);
    await expectRequest({
      url: '/api/internal/payment-sessions', apiKey: paymentKey, audience: 'cinema-payment', scope: 'payments:create',
      key: `booking:${bookingId}`, body: { bookingId, amount: 90000, currency: 'VND', expiresAt },
    });
  });

  it('hoàn tiền', async () => {
    reply = { status: 409 };
    expect(await clients.payment.refund({ paymentId, bookingId, reason: 'Đơn đã hủy' })).toBe(409);
    await expectRequest({
      url: `/api/internal/payments/${paymentId}/refunds`, apiKey: paymentKey, audience: 'cinema-payment',
      scope: 'payments:refund', key: `refund:${paymentId}`, body: { bookingId, reason: 'Đơn đã hủy' },
    });
  });

  it('gửi email vé', async () => {
    reply = { status: 202 };
    const data = { bookingCode: 'EXAMP7E001', tickets: [] };
    expect(await clients.notification.sendTicketEmail({ bookingId, recipient: 'khach@example.com', data })).toBe(202);
    await expectRequest({
      url: '/api/internal/notifications/email', apiKey: notificationKey, audience: 'cinema-notification',
      scope: 'email:ticket', key: `ticket-email:${bookingId}`,
      body: { template: 'ticket', recipient: 'khach@example.com', data },
    });
  });

  it.each([
    ['status khác 201', { status: 409 }],
    ['response sai dạng', { status: 201, body: { data: { ...session, checkoutUrl: 'x' } } }],
    ['chuyển hướng', { status: 307, headers: { Location: '/elsewhere' } }],
  ])('tạo phiên báo lỗi khi %s', async (_name, response) => {
    reply = response;
    await expect(clients.payment.createSession({ bookingId, amount: 1, expiresAt })).rejects.toThrow('Payment');
    expect(received).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('thiếu cấu hình thì không gửi request', async () => {
    clients = createServiceClients({ config: { ...config, PAYMENT_API_KEY: undefined }, logger });
    await expect(clients.payment.refund({ paymentId, bookingId, reason: 'x' })).rejects.toThrow('Chưa cấu hình Payment');
    clients = createServiceClients({ config: { ...config, SERVICE_AUTH_PRIVATE_KEY: undefined }, logger });
    await expect(clients.notification.sendTicketEmail({ bookingId })).rejects.toThrow('Chưa cấu hình Notification');
    expect(received).toEqual([]);
  });
});

describe('D6 worker', () => {
  const pending = { bookingId: randomUUID(), kind: 'refund', attempts: 1 };

  it('chạy tiếp ngay khi còn việc, vẫn sống sau lỗi và dừng êm', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const runNext = vi.fn()
      .mockRejectedValueOnce(new Error('mất kết nối'))
      .mockResolvedValueOnce({ ...pending, status: 200, finished: true })
      .mockResolvedValueOnce({ ...pending, status: 404, finished: true })
      .mockResolvedValueOnce({ ...pending, status: null, finished: false })
      .mockResolvedValue(null);
    const expireDue = vi.fn().mockResolvedValue(0);
    const worker = startBookingWorker({ jobs: { runNext, expireDue }, logger, pollMs: 5, expireMs: 5 });
    await vi.waitFor(() => {
      expect(runNext.mock.calls.length).toBeGreaterThan(5);
      expect(expireDue.mock.calls.length).toBeGreaterThan(1);
    });
    await worker.stop();
    const calls = runNext.mock.calls.length;
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    expect(runNext).toHaveBeenCalledTimes(calls);
    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it('stop chờ việc đang chạy', async () => {
    let finishJob;
    const runNext = vi.fn(() => new Promise((resolve) => { finishJob = resolve; }));
    const worker = startBookingWorker({ jobs: { runNext, expireDue: async () => 0 }, logger: {} });
    await vi.waitFor(() => expect(runNext).toHaveBeenCalled());
    let stopped = false;
    const stopping = worker.stop().then(() => { stopped = true; });
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(stopped).toBe(false);
    finishJob(null);
    await stopping;
    expect(runNext).toHaveBeenCalledOnce();
  });
});
