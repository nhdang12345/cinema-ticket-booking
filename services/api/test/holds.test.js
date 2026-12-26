import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createHoldRouter } from '../src/modules/holds/router.js';
import { MAX_SEATS_PER_HOLD, holdCreate } from '../src/modules/holds/schemas.js';

const seatIds = [randomUUID()];
const token = 'a'.repeat(43);

function setup(auth) {
  const db = Object.assign(vi.fn(), { transaction: vi.fn(), raw: vi.fn() });
  const authenticate = vi.fn((req, res, next) => { req.auth = auth; next(); });
  const app = createApp({ routes: [['/', createHoldRouter({ db, authenticate, tokenSecret: 'x'.repeat(32) })]] });
  return { app, db, authenticate };
}
const post = (app) => request(app).post(`/showtimes/${randomUUID()}/holds`);

describe('D5 đầu vào giữ ghế', () => {
  it('chuẩn hóa UUID và nhận tối đa 8 đơn vị ghế', () => {
    const ids = Array.from({ length: MAX_SEATS_PER_HOLD }, () => randomUUID());
    expect(holdCreate.parse({ seatIds: ids.map((id) => id.toUpperCase()) })).toEqual({ seatIds: ids });
    expect(holdCreate.safeParse({ seatIds: [...ids, randomUUID()] }).success).toBe(false);
  });

  it.each([
    {}, { seatIds: [] }, { seatIds: ['bad'] }, { seatIds: seatIds[0] },
    { seatIds: [seatIds[0], seatIds[0].toUpperCase()] }, { seatIds, userId: randomUUID() },
  ])('từ chối body sai trước khi chạm CSDL: %j', async (body) => {
    const { app, db } = setup();
    const res = await post(app).set('Idempotency-Key', randomUUID()).send(body).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it.each([undefined, 'not-a-uuid'])('yêu cầu Idempotency-Key là UUID: %s', async (key) => {
    const { app, db } = setup();
    const req = post(app).send({ seatIds });
    if (key) req.set('Idempotency-Key', key);
    const res = await req.expect('Cache-Control', 'no-store').expect(400);
    expect(res.body.error.details[0].field).toBe('Idempotency-Key');
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it.each(['staff', 'manager', 'admin'])('vai trò %s không được giữ ghế', async (role) => {
    const { app, db } = setup({ userId: randomUUID(), role });
    await post(app).set('Authorization', 'Bearer x').set('Idempotency-Key', randomUUID()).send({ seatIds }).expect(403);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('chỉ xác thực khi request có Authorization', async () => {
    const { app, authenticate } = setup();
    await post(app).send({}).expect(400);
    expect(authenticate).not.toHaveBeenCalled();
    await post(app).set('Authorization', 'Basic x').send({}).expect(400);
    expect(authenticate).toHaveBeenCalledOnce();
  });

  it.each([undefined, 'ngắn', `${token}a`])('nhả ghế cần X-Hold-Token đúng dạng: %s', async (value) => {
    const { app, db } = setup();
    const req = request(app).delete(`/holds/${randomUUID()}`);
    if (value) req.set('X-Hold-Token', encodeURIComponent(value));
    await req.expect(401);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('D5 cấu hình', () => {
  const env = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/x', JWT_ACCESS_SECRET: 'x'.repeat(32),
    JWT_ISSUER: 'i', JWT_AUDIENCE: 'a', CORS_ORIGINS: 'http://localhost:5173',
  };
  it('có mặc định theo đề xuất C3 và cho phép đổi', () => {
    expect(parseEnv(env)).toMatchObject({
      SEAT_HOLD_MINUTES: 10, SEAT_HOLD_MAX_ACTIVE_PER_USER: 3, SEAT_HOLD_MAX_ACTIVE_PER_IP: 5,
    });
    expect(parseEnv({ ...env, SEAT_HOLD_MINUTES: '5' }).SEAT_HOLD_MINUTES).toBe(5);
    expect(() => parseEnv({ ...env, SEAT_HOLD_MINUTES: '0' })).toThrow('SEAT_HOLD_MINUTES');
  });
});
