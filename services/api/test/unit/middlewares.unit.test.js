import { SignJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { authorize, createAuthenticate, scopeToCinema } from '../../src/middlewares/auth.js';
import { errorHandler } from '../../src/middlewares/errorHandler.js';
import { requireAllowedOrigin } from '../../src/middlewares/security.js';
import { validate } from '../../src/middlewares/validate.js';
import { signAccessToken } from '../../src/modules/auth/auth.tokens.js';
import { AppError } from '../../src/utils/errors.js';

const config = {
  JWT_ACCESS_SECRET: 'middleware_unit_test_secret_32_bytes!!',
  JWT_ISSUER: 'cinema-api',
  JWT_AUDIENCE: 'cinema-web',
  JWT_ACCESS_TTL_SECONDS: 900,
};

function mockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('middlewares (auth, validate, security, errorHandler)', () => {
  it('authenticate gắn req.auth và req.user khi Bearer token hợp lệ', async () => {
    const token = await signAccessToken(
      { id: 'u-1', role: 'manager', cinema_id: 'c-1' },
      config,
    );
    const req = { get: (h) => (h.toLowerCase() === 'authorization' ? `Bearer ${token}` : undefined) };
    const next = vi.fn();

    await createAuthenticate(config)(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.auth).toEqual({ userId: 'u-1', role: 'manager', cinemaId: 'c-1' });
    expect(req.user).toEqual({ id: 'u-1', role: 'manager', cinemaId: 'c-1' });
  });

  it('authenticate trả 401 khi thiếu header Authorization', async () => {
    const req = { get: () => undefined };
    const next = vi.fn();

    await createAuthenticate(config)(req, {}, next);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(401);
  });

  it('authenticate trả 401 khi access token thiếu exp', async () => {
    const key = new TextEncoder().encode(config.JWT_ACCESS_SECRET);
    const token = await new SignJWT({ role: 'customer' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u-1')
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setIssuedAt()
      .sign(key);
    const req = { get: () => `Bearer ${token}` };
    const next = vi.fn();

    await createAuthenticate(config)(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(401);
    expect(req.auth).toBeUndefined();
  });

  it('authenticate chấp nhận access token trước 15 phút và trả 401 đúng lúc hết hạn', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
      const token = await signAccessToken({ id: 'u-1', role: 'customer' }, config);
      const authenticate = createAuthenticate(config);
      const get = () => `Bearer ${token}`;

      vi.setSystemTime(new Date('2026-01-01T10:14:59Z'));
      const validRequest = { get };
      const nextValid = vi.fn();
      await authenticate(validRequest, {}, nextValid);
      expect(nextValid).toHaveBeenCalledExactlyOnceWith();
      expect(validRequest.auth.userId).toBe('u-1');

      vi.setSystemTime(new Date('2026-01-01T10:15:00Z'));
      const expiredRequest = { get };
      const nextExpired = vi.fn();
      await authenticate(expiredRequest, {}, nextExpired);
      expect(nextExpired).toHaveBeenCalledOnce();
      expect(nextExpired.mock.calls[0][0]).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
      expect(expiredRequest.auth).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('authorize cho phép đúng vai trò và trả 403 khi sai vai trò', () => {
    const mw = authorize('admin', 'manager');
    const nextOk = vi.fn();
    mw({ user: { id: 'u1', role: 'manager' } }, {}, nextOk);
    expect(nextOk).toHaveBeenCalledWith();

    const nextDenied = vi.fn();
    mw({ user: { id: 'u2', role: 'customer' } }, {}, nextDenied);
    expect(nextDenied.mock.calls[0][0].status).toBe(403);
  });

  it('scopeToCinema đặt null cho admin và cinemaId cho manager/staff', () => {
    const adminReq = { user: { id: 'a1', role: 'admin', cinemaId: null } };
    const next1 = vi.fn();
    scopeToCinema(adminReq, {}, next1);
    expect(adminReq.cinemaScope).toBeNull();
    expect(next1).toHaveBeenCalledWith();

    const staffReq = { user: { id: 's1', role: 'staff', cinemaId: 'c-1' } };
    const next2 = vi.fn();
    scopeToCinema(staffReq, {}, next2);
    expect(staffReq.cinemaScope).toBe('c-1');
    expect(next2).toHaveBeenCalledWith();
  });

  it('scopeToCinema trả 403 nếu manager/staff thiếu cinemaId hoặc là customer', () => {
    const next1 = vi.fn();
    scopeToCinema({ user: { id: 'm1', role: 'manager', cinemaId: null } }, {}, next1);
    expect(next1.mock.calls[0][0].status).toBe(403);

    const next2 = vi.fn();
    scopeToCinema({ user: { id: 'c1', role: 'customer', cinemaId: null } }, {}, next2);
    expect(next2.mock.calls[0][0].status).toBe(403);
  });

  it('validate gán req.valid khi hợp lệ và trả 400 VALIDATION_ERROR khi lỗi', () => {
    const mw = validate({
      body: z.object({ name: z.string().min(2) }),
      query: z.object({ page: z.coerce.number().int().positive().default(1) }),
    });

    const reqOk = { body: { name: 'CGV' }, query: { page: '2' }, params: {} };
    const nextOk = vi.fn();
    mw(reqOk, {}, nextOk);
    expect(nextOk).toHaveBeenCalledWith();
    expect(reqOk.valid).toEqual({ body: { name: 'CGV' }, query: { page: 2 } });

    const reqBad = { body: { name: 'A' }, query: {}, params: {} };
    const nextBad = vi.fn();
    mw(reqBad, {}, nextBad);
    const err = nextBad.mock.calls[0][0];
    expect(err.status).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('requireAllowedOrigin cho phép origin hợp lệ và trả 403 khi thiếu hoặc lạ', () => {
    const mw = requireAllowedOrigin(['http://localhost:5173']);

    const nextOk = vi.fn();
    mw({ get: () => 'http://localhost:5173' }, {}, nextOk);
    expect(nextOk).toHaveBeenCalledWith();

    const nextMissing = vi.fn();
    mw({ get: () => undefined }, {}, nextMissing);
    expect(nextMissing.mock.calls[0][0].status).toBe(403);

    const nextForeign = vi.fn();
    mw({ get: () => 'https://evil.example.com' }, {}, nextForeign);
    expect(nextForeign.mock.calls[0][0].status).toBe(403);
  });

  it('errorHandler định dạng AppError và che giấu stack/lỗi CSDL trên 500', () => {
    const res400 = mockRes();
    errorHandler(new AppError(400, 'BAD_INPUT', 'Lỗi nhập', [{ field: 'email' }]), {}, res400, () => {});
    expect(res400.statusCode).toBe(400);
    expect(res400.body).toEqual({
      error: { code: 'BAD_INPUT', message: 'Lỗi nhập', details: [{ field: 'email' }] },
    });

    const res500 = mockRes();
    const dbErr = new Error('relation "users" does not exist');
    errorHandler(dbErr, { log: { error: vi.fn() } }, res500, () => {});
    expect(res500.statusCode).toBe(500);
    expect(res500.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra' },
    });
  });
});
