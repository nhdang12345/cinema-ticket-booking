import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { createRateLimiters } from '../../src/middlewares/security.js';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.js';

const testDbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL_TEST;
const ALLOWED_ORIGIN = 'http://localhost:5173';
const schema = `tv1_auth_${randomUUID().replaceAll('-', '')}`;

describe.skipIf(!testDbUrl)('Auth API Integration', () => {
  let adminDb;
  let db;
  let app;
  let config;
  let schemaCreated = false;

  beforeAll(async () => {
    config = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: testDbUrl,
      JWT_ACCESS_SECRET: 'integration_test_secret_key_at_least_32_bytes',
      JWT_ISSUER: 'cinema-api',
      JWT_AUDIENCE: 'cinema-web',
      CORS_ORIGINS: ALLOWED_ORIGIN,
      BCRYPT_COST: '4',
      AUTH_LOGIN_RATE_LIMIT_MAX: '5',
    });

    adminDb = knex({
      client: 'pg',
      connection: testDbUrl,
      pool: { min: 0, max: 1 },
    });
    await adminDb.raw('CREATE SCHEMA ??', [schema]);
    schemaCreated = true;

    db = knex({
      client: 'pg',
      connection: testDbUrl,
      searchPath: [schema],
      pool: { min: 0, max: 2 },
      migrations: { directory: './migrations', schemaName: schema },
    });

    await db.migrate.latest();
  });

  beforeEach(async () => {
    await db('email_verifications').del();
    await db('refresh_tokens').del();
    await db('users').del();

    const { loginLimiter, resendLimiter } = createRateLimiters(config);
    app = createApp({
      serviceName: 'api',
      config,
      routes: [['/api/auth', createAuthRouter({ db, config, loginLimiter, resendLimiter })]],
    });
  });

  afterAll(async () => {
    if (db) {
      await db.destroy();
    }
    if (adminDb) {
      if (schemaCreated) {
        await adminDb.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
      }
      await adminDb.destroy();
    }
  });

  it('POST /api/auth/register tạo customer (bỏ qua role gửi lên), không trả password_hash', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'NewUser@Example.com',
      password: 'Password@123',
      fullName: 'Nguyễn Văn A',
      role: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.user.email).toBe('newuser@example.com');
    expect(res.body.user.role).toBe('customer');
    expect(JSON.stringify(res.body)).not.toContain('password_hash');

    const dup = await request(app).post('/api/auth/register').send({
      email: 'newuser@example.com',
      password: 'Password@123',
      fullName: 'Duplicate',
    });
    expect(dup.status).toBe(409);
  });

  it('POST /api/auth/login trả accessToken + cookie HttpOnly và cùng một lỗi khi sai email/mật khẩu', async () => {
    await request(app).post('/api/auth/register').send({
      email: 'user@cinema.local',
      password: 'Password@123',
      fullName: 'User Demo',
    });

    const okRes = await request(app).post('/api/auth/login').send({
      email: 'user@cinema.local',
      password: 'Password@123',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.accessToken).toBeTypeOf('string');
    expect(okRes.body.refreshToken).toBeUndefined();
    const setCookie = okRes.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('refresh_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api/auth');

    const wrongPass = await request(app).post('/api/auth/login').send({
      email: 'user@cinema.local',
      password: 'WrongPassword',
    });
    const wrongEmail = await request(app).post('/api/auth/login').send({
      email: 'missing@cinema.local',
      password: 'WrongPassword',
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(wrongPass.body.error).toEqual(wrongEmail.body.error);
  });

  it('GET /api/auth/me trả thông tin user khi có Bearer token và 401 khi thiếu token', async () => {
    await request(app).post('/api/auth/register').send({
      email: 'me@cinema.local',
      password: 'Password@123',
      fullName: 'Me User',
    });
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'me@cinema.local',
      password: 'Password@123',
    });

    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('me@cinema.local');
    expect(meRes.body.user.password_hash).toBeUndefined();
  });

  it('POST /api/auth/refresh xoay vòng token, kiểm Origin và thu hồi cả họ khi dùng lại token cũ', async () => {
    await request(app).post('/api/auth/register').send({
      email: 'rotate@cinema.local',
      password: 'Password@123',
      fullName: 'Rotate User',
    });
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'rotate@cinema.local',
      password: 'Password@123',
    });
    const cookie1 = loginRes.headers['set-cookie'][0].split(';')[0];

    // Origin lạ bị 403
    const badOrigin = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', 'https://evil.example.com')
      .set('Cookie', cookie1);
    expect(badOrigin.status).toBe(403);

    // Refresh lần 1 thành công và cấp cookie2
    const refresh1 = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', cookie1);
    expect(refresh1.status).toBe(200);
    expect(refresh1.body.accessToken).toBeTypeOf('string');
    const cookie2 = refresh1.headers['set-cookie'][0].split(';')[0];
    expect(cookie2).not.toBe(cookie1);

    // Dùng lại cookie1 -> 401 và thu hồi cả họ
    const reuse = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', cookie1);
    expect(reuse.status).toBe(401);

    // cookie2 cùng họ cũng bị thu hồi -> 401
    const afterRevoke = await request(app)
      .post('/api/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Cookie', cookie2);
    expect(afterRevoke.status).toBe(401);
  });

  it('A4: thu hồi cả nhóm khi refresh và logout chạy đồng thời', async () => {
    const credentials = { email: 'family@cinema.local', password: 'Password@123' };
    await request(app).post('/api/auth/register').send({ ...credentials, fullName: 'Family User' });
    const login = await request(app).post('/api/auth/login').send(credentials);
    expect(login.status).toBe(200);
    const firstCookie = login.headers['set-cookie'][0].split(';')[0];

    const rotated = await request(app).post('/api/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN).set('Cookie', firstCookie);
    expect(rotated.status).toBe(200);
    const currentCookie = rotated.headers['set-cookie'][0].split(';')[0];
    const [{ family_id: familyId }] = await db('refresh_tokens').select('family_id');

    const [refresh, logout] = await Promise.all([
      request(app).post('/api/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN).set('Cookie', currentCookie),
      request(app).post('/api/auth/logout')
        .set('Origin', ALLOWED_ORIGIN).set('Cookie', firstCookie),
    ]);

    expect([200, 401]).toContain(refresh.status);
    expect(logout.status).toBe(204);
    const activeTokens = await db('refresh_tokens').where({ family_id: familyId }).whereNull('revoked_at');
    expect(activeTokens).toHaveLength(0);
  });

  it('A4: refresh token đã hết hạn trả 401, xóa cookie và không cấp token thay thế', async () => {
    const credentials = { email: 'expired@cinema.local', password: 'Password@123' };
    await request(app).post('/api/auth/register').send({ ...credentials, fullName: 'Expired User' });
    const login = await request(app).post('/api/auth/login').send(credentials);
    expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    await db('refresh_tokens').update({ expires_at: db.raw("NOW() - INTERVAL '1 minute'") });

    const response = await request(app).post('/api/auth/refresh')
      .set('Origin', ALLOWED_ORIGIN).set('Cookie', cookie);

    expect(response.status).toBe(401);
    expect(response.headers['set-cookie'][0]).toMatch(/^refresh_token=;/);
    const tokens = await db('refresh_tokens').select('used_at', 'replaced_by_id');
    expect(tokens).toEqual([{ used_at: null, replaced_by_id: null }]);
  });

  it('POST /api/auth/logout idempotent (204 kể cả không có cookie) và kiểm Origin', async () => {
    const badOrigin = await request(app)
      .post('/api/auth/logout')
      .set('Origin', 'https://evil.example.com');
    expect(badOrigin.status).toBe(403);

    const noCookie = await request(app)
      .post('/api/auth/logout')
      .set('Origin', ALLOWED_ORIGIN);
    expect(noCookie.status).toBe(204);
  });

  it('POST /api/auth/login trả 429 khi đăng nhập sai liên tục và 413 khi body > 10KB', async () => {
    const bigRes = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: 'Password@123', fullName: 'x'.repeat(12 * 1024) });
    expect(bigRes.status).toBe(413);

    for (let i = 0; i < 5; i += 1) {
      const fail = await request(app).post('/api/auth/login').send({
        email: 'nobody@cinema.local',
        password: 'WrongPassword',
      });
      expect(fail.status).toBe(401);
    }

    const limited = await request(app).post('/api/auth/login').send({
      email: 'nobody@cinema.local',
      password: 'WrongPassword',
    });
    expect(limited.status).toBe(429);
  });

  it('A2: đăng ký gửi link #token=, xác thực email idempotent kể cả sau revoke, và chặn login khi REQUIRE_EMAIL_VERIFICATION=true', async () => {
    const sentEmails = [];
    const mockMailer = {
      async sendVerificationEmail(payload) {
        sentEmails.push(payload);
        return { sent: true };
      },
    };
    const strictConfig = {
      ...config,
      REQUIRE_EMAIL_VERIFICATION: true,
      AUTH_RESEND_RATE_LIMIT_MAX: 3,
    };
    const { loginLimiter, resendLimiter } = createRateLimiters(strictConfig);
    const strictApp = createApp({
      serviceName: 'api',
      config: strictConfig,
      routes: [
        [
          '/api/auth',
          createAuthRouter({ db, config: strictConfig, loginLimiter, resendLimiter, mailer: mockMailer }),
        ],
      ],
    });

    const reg = await request(strictApp).post('/api/auth/register').send({
      email: 'VerifyUser@Example.com',
      password: 'Password@123',
      fullName: 'Verify User',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.emailSent).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].verifyUrl).toContain('/verify-email#token=');
    expect(sentEmails[0].verifyUrl).not.toContain('?token=');

    const token1 = sentEmails[0].verifyUrl.split('#token=')[1];
    const savedTokens = await db('email_verifications').select('*');
    expect(savedTokens).toHaveLength(1);
    expect(sentEmails[0].verificationId).toBe(savedTokens[0].id);
    expect(savedTokens[0].token_hash).not.toBe(token1);

    // Chưa xác thực -> login bị 403 EMAIL_NOT_VERIFIED
    const unverifiedLogin = await request(strictApp).post('/api/auth/login').send({
      email: 'verifyuser@example.com',
      password: 'Password@123',
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    // Tạo thêm token2 (giả lập đã qua cooldown bằng cách lùi created_at của token1)
    await db('email_verifications').update({ created_at: db.raw("NOW() - INTERVAL '120 seconds'") });
    const resendRes = await request(strictApp)
      .post('/api/auth/resend-verification')
      .send({ email: 'verifyuser@example.com' });
    expect(resendRes.status).toBe(200);
    await new Promise((r) => setTimeout(r, 100));
    expect(sentEmails).toHaveLength(2);
    expect(sentEmails[1].verificationId).not.toBe(sentEmails[0].verificationId);
    const token2 = sentEmails[1].verifyUrl.split('#token=')[1];

    // Xác thực bằng token2 -> 200
    const verify2 = await request(strictApp).post('/api/auth/verify-email').send({ token: token2 });
    expect(verify2.status).toBe(200);
    expect(verify2.body).toEqual({ verified: true, alreadyVerified: false });

    // Bấm lại token1 (đã bị revoked_at) -> vẫn trả 200 idempotent
    const verify1Again = await request(strictApp).post('/api/auth/verify-email').send({ token: token1 });
    expect(verify1Again.status).toBe(200);
    expect(verify1Again.body).toEqual({ verified: true, alreadyVerified: true });

    // Đã xác thực -> login thành công 200
    const verifiedLogin = await request(strictApp).post('/api/auth/login').send({
      email: 'verifyuser@example.com',
      password: 'Password@123',
    });
    expect(verifiedLogin.status).toBe(200);

    // Tài khoản bị locked_at -> login bị 403 ACCOUNT_LOCKED dù đã xác thực
    await db('users').where({ email: 'verifyuser@example.com' }).update({ locked_at: db.fn.now() });
    const lockedLogin = await request(strictApp).post('/api/auth/login').send({
      email: 'verifyuser@example.com',
      password: 'Password@123',
    });
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.body.error.code).toBe('ACCOUNT_LOCKED');

    // Token sai -> 400 INVALID_VERIFICATION_TOKEN
    const badToken = await request(strictApp).post('/api/auth/verify-email').send({ token: 'invalid_tok' });
    expect(badToken.status).toBe(400);
    expect(badToken.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
  });

  it('A2: resend-verification trả 429 khi vượt IP limit và có thời gian phản hồi đồng đều giữa các nhánh', async () => {
    const { loginLimiter, resendLimiter } = createRateLimiters({
      ...config,
      AUTH_RESEND_RATE_LIMIT_MAX: 3,
    });
    const limitedApp = createApp({
      serviceName: 'api',
      config,
      routes: [['/api/auth', createAuthRouter({ db, config, loginLimiter, resendLimiter })]],
    });

    for (let i = 0; i < 3; i += 1) {
      const ok = await request(limitedApp)
        .post('/api/auth/resend-verification')
        .send({ email: 'nobody@example.com' });
      expect(ok.status).toBe(200);
    }
    const blocked = await request(limitedApp)
      .post('/api/auth/resend-verification')
      .send({ email: 'nobody@example.com' });
    expect(blocked.status).toBe(429);

    // Đo thời gian phản hồi trung bình với app không giới hạn rate limit
    const unlimitedApp = createApp({
      serviceName: 'api',
      config,
      routes: [['/api/auth', createAuthRouter({ db, config })]],
    });
    await request(unlimitedApp).post('/api/auth/register').send({
      email: 'timing@example.com',
      password: 'Password@123',
      fullName: 'Timing User',
    });

    async function measureAvgMs(email) {
      let total = 0;
      const runs = 20;
      for (let i = 0; i < runs; i += 1) {
        const start = performance.now();
        const res = await request(unlimitedApp).post('/api/auth/resend-verification').send({ email });
        total += performance.now() - start;
        expect(res.status).toBe(200);
      }
      return total / runs;
    }

    const avgMissing = await measureAvgMs('missing-user@example.com');
    const avgExisting = await measureAvgMs('timing@example.com');
    expect(Math.abs(avgExisting - avgMissing)).toBeLessThan(15);
  });
});
