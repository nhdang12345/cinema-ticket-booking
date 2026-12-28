import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { createAuthenticate } from '../../src/middlewares/auth.js';
import { createRateLimiters } from '../../src/middlewares/security.js';
import * as authRepository from '../../src/modules/auth/auth.repository.js';
import { createAuthRouter, createAuthRouters } from '../../src/modules/auth/auth.routes.js';
import { generatePasswordResetToken, hashToken, signAccessToken } from '../../src/modules/auth/auth.tokens.js';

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
    const { authRouter, adminRouter } = createAuthRouters({ db, config, loginLimiter, resendLimiter });
    app = createApp({
      serviceName: 'api',
      config,
      routes: [
        ['/api/auth', authRouter],
        ['/api/admin', createAuthenticate(config)],
        ['/api/admin', adminRouter],
      ],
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
    expect(meRes.headers['cache-control']).toContain('no-store');
    expect(meRes.body.user.email).toBe('me@cinema.local');
    expect(meRes.body.user.password_hash).toBeUndefined();
  });

  it.each(['JWT_ISSUER', 'JWT_AUDIENCE'])('A12: GET /me trả 401 khi JWT có %s sai', async (key) => {
    const registered = await request(app).post('/api/auth/register').send({
      email: 'a12-jwt@cinema.local',
      password: 'Password@123',
      fullName: 'A12 JWT',
    }).expect(201);
    const user = { id: registered.body.user.id, role: 'customer', cinema_id: null };
    const validToken = await signAccessToken(user, config);
    const mismatchedToken = await signAccessToken(user, { ...config, [key]: 'unexpected-test-value' });

    await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${validToken}`)
      .expect(200);

    const denied = await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${mismatchedToken}`)
      .expect(401);
    expect(denied.body.error.code).toBe('UNAUTHORIZED');
  });

  it('A12: login đặt cờ Secure cùng các thuộc tính bảo vệ cookie khi bật COOKIE_SECURE', async () => {
    const credentials = { email: 'a12-cookie@cinema.local', password: 'Password@123' };
    await request(app).post('/api/auth/register')
      .send({ ...credentials, fullName: 'A12 Cookie' })
      .expect(201);

    const secureConfig = { ...config, COOKIE_SECURE: true };
    const secureApp = createApp({
      config: secureConfig,
      routes: [['/api/auth', createAuthRouter({ db, config: secureConfig })]],
    });
    const login = await request(secureApp).post('/api/auth/login').send(credentials).expect(200);
    const [cookie] = login.headers['set-cookie'];

    expect(cookie.split('; ').slice(1)).toEqual(
      expect.arrayContaining(['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/api/auth']),
    );
    expect(login.body).not.toHaveProperty('refreshToken');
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

  async function createUserSessions(email, fullName) {
    const credentials = { email, password: 'Password@123' };
    const registered = await request(app).post('/api/auth/register').send({ ...credentials, fullName });
    expect(registered.status).toBe(201);

    const sessions = [];
    for (let index = 0; index < 2; index += 1) {
      const login = await request(app).post('/api/auth/login').send(credentials);
      expect(login.status).toBe(200);
      sessions.push({
        bearer: `Bearer ${login.body.accessToken}`,
        cookie: login.headers['set-cookie'][0].split(';')[0],
      });
    }
    return { userId: registered.body.user.id, credentials, sessions };
  }

  async function expectSessionsRevoked(userId, sessions) {
    const active = await db('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at');
    expect(active).toHaveLength(0);
    for (const { cookie } of sessions) {
      const response = await request(app).post('/api/auth/refresh')
        .set('Origin', ALLOWED_ORIGIN)
        .set('Cookie', cookie);
      expect(response.status).toBe(401);
    }
  }

  it('A5: đổi mật khẩu kiểm tra mật khẩu hiện tại và thu hồi mọi phiên khi thành công', async () => {
    const { userId, credentials, sessions } = await createUserSessions('password@cinema.local', 'Password User');
    const newPassword = 'NewPassword@456';
    const changePassword = (currentPassword) => request(app).post('/api/auth/change-password')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', sessions[0].bearer)
      .set('Cookie', sessions[0].cookie)
      .send({ currentPassword, newPassword });

    const wrongPassword = await changePassword('WrongPassword@456');
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
    expect(await db('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at')).toHaveLength(2);

    const changed = await changePassword(credentials.password);
    expect(changed.status).toBe(204);
    expect(changed.headers['set-cookie'][0]).toMatch(/^refresh_token=;/);
    await expectSessionsRevoked(userId, sessions);

    const oldLogin = await request(app).post('/api/auth/login').send(credentials);
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(app).post('/api/auth/login').send({ ...credentials, password: newPassword });
    expect(newLogin.status).toBe(200);
  });

  it('A5: admin chỉ khóa được tài khoản ngoài role admin và thu hồi mọi phiên của tài khoản đó', async () => {
    const { userId, credentials, sessions } = await createUserSessions('locked@cinema.local', 'Locked User');
    const adminCredentials = { email: 'admin@cinema.local', password: 'Password@123' };
    const registered = await request(app).post('/api/auth/register').send({ ...adminCredentials, fullName: 'Admin User' });
    expect(registered.status).toBe(201);
    await db('users').where({ id: registered.body.user.id }).update({ role: 'admin' });
    const adminLogin = await request(app).post('/api/auth/login').send(adminCredentials);
    expect(adminLogin.status).toBe(200);

    const lockUser = (id, bearer) => request(app).patch(`/api/admin/users/${id}/lock`)
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', bearer);

    const denied = await lockUser(userId, sessions[0].bearer);
    expect(denied.status).toBe(403);
    expect((await db('users').where({ id: userId }).first()).locked_at).toBeNull();

    const adminBearer = `Bearer ${adminLogin.body.accessToken}`;
    const adminId = registered.body.user.id;
    const selfLock = await lockUser(adminId.toUpperCase(), adminBearer);
    expect(selfLock.status).toBe(403);
    expect(selfLock.body.error.code).toBe('CANNOT_LOCK_SELF');
    expect((await db('users').where({ id: adminId }).first()).locked_at).toBeNull();
    expect(await db('refresh_tokens').where({ user_id: adminId }).whereNull('revoked_at')).toHaveLength(1);

    const otherAdmin = await createUserSessions('other-admin@cinema.local', 'Other Admin');
    await db('users').where({ id: otherAdmin.userId }).update({ role: 'admin' });
    const deniedAdminLock = await lockUser(otherAdmin.userId, adminBearer);
    expect(deniedAdminLock.status).toBe(403);
    expect(deniedAdminLock.body.error.code).toBe('CANNOT_LOCK_ADMIN');
    expect((await db('users').where({ id: otherAdmin.userId }).first()).locked_at).toBeNull();
    const otherAdminTokens = await db('refresh_tokens').where({ user_id: otherAdmin.userId });
    expect(otherAdminTokens).toHaveLength(otherAdmin.sessions.length);
    expect(otherAdminTokens.every(({ revoked_at }) => revoked_at === null)).toBe(true);

    expect((await lockUser('invalid-id', adminBearer)).status).toBe(400);
    expect((await lockUser(randomUUID(), adminBearer)).status).toBe(404);
    expect((await lockUser(userId, adminBearer)).status).toBe(204);
    const lockedAt = (await db('users').where({ id: userId }).first()).locked_at;
    expect(lockedAt).toBeInstanceOf(Date);
    await expectSessionsRevoked(userId, sessions);

    const login = await request(app).post('/api/auth/login').send(credentials);
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_LOCKED');

    expect((await lockUser(userId, adminBearer)).status).toBe(204);
    expect((await db('users').where({ id: userId }).first()).locked_at).toEqual(lockedAt);
  });

  it('A13: admin mở khóa tài khoản, cập nhật trạng thái và không khôi phục phiên cũ', async () => {
    const target = await createUserSessions('a13-target@cinema.local', 'A13 Target');
    const admin = await createUserSessions('a13-admin@cinema.local', 'A13 Admin');

    await db('users').where({ id: admin.userId }).update({ role: 'admin' });
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send(admin.credentials)
      .expect(200);
    const adminBearer = `Bearer ${adminLogin.body.accessToken}`;

    const patchStatus = (id, action, bearer = adminBearer, origin = ALLOWED_ORIGIN) => request(app)
      .patch(`/api/admin/users/${id}/${action}`)
      .set('Origin', origin)
      .set('Authorization', bearer);

    async function getTargetFromList() {
      const response = await request(app)
        .get('/api/admin/users')
        .set('Authorization', adminBearer)
        .expect(200);
      const user = response.body.data.find(({ id }) => id === target.userId);
      expect(user).toBeDefined();
      return user;
    }

    expect((await getTargetFromList()).lockedAt).toBeNull();
    await patchStatus(target.userId, 'lock').expect(204);
    expect((await getTargetFromList()).lockedAt).toEqual(expect.any(String));

    await patchStatus(target.userId, 'unlock', target.sessions[0].bearer).expect(403);
    await patchStatus(target.userId, 'unlock', adminBearer, 'https://other.example.com').expect(403);

    const blocked = await request(app)
      .post('/api/auth/login')
      .send(target.credentials)
      .expect(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_LOCKED');

    const forbidden = await patchStatus(admin.userId, 'unlock').expect(403);
    expect(forbidden.body.error.code).toBe('CANNOT_UNLOCK_ADMIN');
    await patchStatus(randomUUID(), 'unlock').expect(404);
    await patchStatus('invalid-id', 'unlock').expect(400);

    await patchStatus(target.userId, 'unlock').expect(204);
    const unlocked = await getTargetFromList();
    expect(unlocked.lockedAt).toBeNull();

    await patchStatus(target.userId, 'unlock').expect(204);
    expect((await getTargetFromList()).updatedAt).toBe(unlocked.updatedAt);

    await expectSessionsRevoked(target.userId, target.sessions);
    await request(app).post('/api/auth/login').send(target.credentials).expect(200);
  });

  it('A17: gửi cùng phản hồi, dùng link một lần và thu hồi mọi phiên sau khi đặt lại', async () => {
    const { userId, credentials, sessions } = await createUserSessions('recover@example.test', 'Recover User');
    await db('users').where({ id: userId }).update({ email_verified_at: db.fn.now() });
    const mailer = { sendPasswordResetEmail: vi.fn() };
    const router = createAuthRouter({ db, config, mailer });
    const resetApp = createApp({ config, routes: [['/api/auth', router]] });
    const forgot = (email) => request(resetApp).post('/api/auth/forgot-password').send({ email });
    const reset = (token, newPassword = 'NewPassword@456') => request(resetApp)
      .post('/api/auth/reset-password').set('Origin', ALLOWED_ORIGIN).send({ token, newPassword });

    const missing = await forgot('unknown@example.test').expect(202);
    const known = await forgot(credentials.email.toUpperCase()).expect(202);
    expect(known.body).toEqual(missing.body);
    expect(known.headers['cache-control']).toBe('no-store');

    await vi.waitFor(() => expect(mailer.sendPasswordResetEmail).toHaveBeenCalledTimes(1));
    const { to, resetUrl } = mailer.sendPasswordResetEmail.mock.calls[0][0];
    expect(to).toBe(credentials.email);
    const url = new URL(resetUrl);
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    expect(url.pathname).toBe('/reset-password');
    expect(url.search).toBe('');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const resetRow = await db('password_resets').where({ user_id: userId }).first();
    expect(resetRow.token_hash).toBe(hashToken(token));
    expect(resetRow.expires_at - resetRow.created_at).toBeGreaterThan(29 * 60 * 1000);

    const expired = generatePasswordResetToken();
    const otherLink = generatePasswordResetToken();
    await db('password_resets').insert([
      { user_id: userId, token_hash: hashToken(expired), expires_at: db.raw("now() - interval '1 second'") },
      { user_id: userId, token_hash: hashToken(otherLink), expires_at: db.raw("now() + interval '30 minutes'") },
    ]);

    const invalid = await reset(expired).expect(400);
    expect(invalid.body.error.code).toBe('INVALID_PASSWORD_RESET_TOKEN');
    await reset(token, 'ắ'.repeat(25)).expect(400);
    await request(resetApp).post('/api/auth/reset-password').send({ token, newPassword: 'NewPassword@456' })
      .expect(403);

    const concurrent = await Promise.all([reset(token), reset(token)]);
    expect(concurrent.map(({ status }) => status).sort()).toEqual([204, 400]);
    const success = concurrent.find(({ status }) => status === 204);
    expect(success.headers['set-cookie'][0]).toMatch(/^refresh_token=;/);
    await reset(otherLink).expect(400);
    await expectSessionsRevoked(userId, sessions);

    await request(app).post('/api/auth/login').send(credentials).expect(401);
    await request(app).post('/api/auth/login')
      .send({ ...credentials, password: 'NewPassword@456' }).expect(200);
  });

  it('A17: giới hạn yêu cầu đặt lại mật khẩu theo IP', async () => {
    const forgot = () => request(app).post('/api/auth/forgot-password').send({ email: 'missing@example.test' });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await forgot().expect(202);
    }
    const limited = await forgot().expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('A5: đăng xuất mọi phiên thu hồi hai nhóm token của cùng tài khoản', async () => {
    const { userId, sessions } = await createUserSessions('logout-all@cinema.local', 'Logout User');
    const response = await request(app).post('/api/auth/logout-all')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', sessions[0].bearer)
      .set('Cookie', sessions[0].cookie);

    expect(response.status).toBe(204);
    expect(response.headers['set-cookie'][0]).toMatch(/^refresh_token=;/);
    await expectSessionsRevoked(userId, sessions);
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
    await vi.waitFor(() => expect(sentEmails).toHaveLength(2), { timeout: 3000 });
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

  it('A2: resend-verification trả 429 khi vượt IP limit', async () => {
    const { loginLimiter, resendLimiter } = createRateLimiters({
      ...config,
      AUTH_RESEND_RATE_LIMIT_MAX: 3,
    });
    // Tác vụ nền kết thúc khi không tìm thấy user. Ca rate limit không cần tra DB.
    const repoFactory = vi.spyOn(authRepository, 'createAuthRepository')
      .mockReturnValueOnce({ findUserByEmail: async () => undefined });
    let router;
    try {
      router = createAuthRouter({ db, config, loginLimiter, resendLimiter });
    } finally {
      repoFactory.mockRestore();
    }
    const limitedApp = createApp({
      serviceName: 'api',
      config,
      routes: [['/api/auth', router]],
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
  });

  it('A14: lọc tên, email, vai trò, rạp và trạng thái trước khi phân trang', async () => {
    const admin = await createUserSessions('a14-admin@example.com', 'Admin A14');
    const byName = await createUserSessions('a14-one@example.com', 'Tuan Nguyen 100%_');
    const byEmail = await createUserSessions('a14-nguyen@example.com', 'Binh Le');
    const active = await createUserSessions('a14-three@example.com', 'Hanh Nguyen');
    const otherCinema = await createUserSessions('a14-four@example.com', 'Linh Nguyen');
    const manager = await createUserSessions('a14-five@example.com', 'An Nguyen');
    const [cinema, differentCinema] = await db('cinemas')
      .insert([
        { id: randomUUID(), name: 'Rạp A14', city: 'Hồ Chí Minh', address: 'Địa chỉ test 1' },
        { id: randomUUID(), name: 'Rạp khác A14', city: 'Hồ Chí Minh', address: 'Địa chỉ test 2' },
      ])
      .returning('id');

    await db('users').where({ id: admin.userId }).update({ role: 'admin' });
    await db('users')
      .whereIn('id', [byName.userId, byEmail.userId, active.userId])
      .update({ role: 'staff', cinema_id: cinema.id });
    await db('users').where({ id: otherCinema.userId })
      .update({ role: 'staff', cinema_id: differentCinema.id });
    await db('users').where({ id: manager.userId })
      .update({ role: 'manager', cinema_id: cinema.id });
    await db('users')
      .whereIn('id', [byName.userId, byEmail.userId, otherCinema.userId, manager.userId])
      .update({ locked_at: db.fn.now() });

    const login = await request(app).post('/api/auth/login').send(admin.credentials).expect(200);
    const bearer = `Bearer ${login.body.accessToken}`;
    const list = (query) => request(app)
      .get('/api/admin/users')
      .set('Authorization', bearer)
      .query(query);

    const filters = {
      q: '  NGUYEN  ',
      role: 'staff',
      cinemaId: cinema.id,
      status: 'locked',
      pageSize: 1,
    };
    const first = await list({ ...filters, page: 1 }).expect(200);
    const second = await list({ ...filters, page: 2 }).expect(200);

    expect(first.body.pagination).toMatchObject({ total: 2, totalPages: 2 });
    expect(second.body.pagination).toMatchObject({ total: 2, totalPages: 2 });
    expect(first.body.data).toHaveLength(1);
    expect(second.body.data).toHaveLength(1);
    expect([first.body.data[0].id, second.body.data[0].id].sort())
      .toEqual([byName.userId, byEmail.userId].sort());

    const unlocked = await list({ ...filters, status: 'active' }).expect(200);
    expect(unlocked.body.data.map(({ id }) => id)).toEqual([active.userId]);
    const literal = await list({ q: '%_' }).expect(200);
    expect(literal.body.data.map(({ id }) => id)).toEqual([byName.userId]);
    const empty = await list({ q: 'khong-co-ket-qua-a14' }).expect(200);
    expect(empty.body.data).toEqual([]);
    expect(empty.body.pagination).toMatchObject({ total: 0, totalPages: 0 });

    await list({ status: 'unknown' }).expect(400);
    await list({ role: 'unknown' }).expect(400);
    await list({ cinemaId: 'invalid-id' }).expect(400);
    await list({ q: 'x'.repeat(101) }).expect(400);

    await request(app).patch(`/api/admin/users/${byName.userId}/unlock`)
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', bearer)
      .expect(204);

    const remaining = await list(filters).expect(200);
    expect(remaining.body.pagination.total).toBe(1);
    expect(remaining.body.data.map(({ id }) => id)).toEqual([byEmail.userId]);
  });

  it('A8: admin xem danh sách, gán rạp và thu hồi refresh token cũ', async () => {
    const target = await createUserSessions('a8-user@example.com', 'A8 User');
    const actor = await createUserSessions('a8-admin@example.com', 'A8 Admin');

    // Chỉ nâng quyền trực tiếp trong database test để tạo fixture admin.
    await db('users').where({ id: actor.userId }).update({ role: 'admin' });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send(actor.credentials)
      .expect(200);
    const adminBearer = `Bearer ${adminLogin.body.accessToken}`;

    await request(app).get('/api/admin/users').expect(401);
    await request(app)
      .get('/api/admin/users')
      .set('Authorization', target.sessions[0].bearer)
      .expect(403);

    await request(app)
      .get('/api/admin/users?pageSize=101')
      .set('Authorization', adminBearer)
      .expect(400);

    const list = await request(app)
      .get('/api/admin/users?page=1&pageSize=1')
      .set('Authorization', adminBearer)
      .expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.pagination).toEqual({
      page: 1, pageSize: 1, total: 2, totalPages: 2,
    });
    expect(list.body.data[0]).not.toHaveProperty('password_hash');

    const [cinema] = await db('cinemas')
      .insert({ id: randomUUID(), name: 'Rạp A8', city: 'Hồ Chí Minh', address: 'Địa chỉ test' })
      .returning('id');

    const patchAccess = (body, userId = target.userId) => request(app)
      .patch(`/api/admin/users/${userId}/access`)
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', adminBearer)
      .send(body);

    await patchAccess({ role: 'staff', cinemaId: null }).expect(400);
    await patchAccess({ role: 'admin', cinemaId: null }).expect(400);
    const missingCinema = await patchAccess({ role: 'staff', cinemaId: randomUUID() }).expect(404);
    expect(missingCinema.body.error.code).toBe('CINEMA_NOT_FOUND');
    const protectedAdmin = await patchAccess({ role: 'customer', cinemaId: null }, actor.userId).expect(403);
    expect(protectedAdmin.body.error.code).toBe('CANNOT_UPDATE_ADMIN');

    await patchAccess({ role: 'customer', cinemaId: null }).expect(200);
    const activeTokens = await db('refresh_tokens').where({ user_id: target.userId }).whereNull('revoked_at');
    expect(activeTokens).toHaveLength(2);
    const updated = await patchAccess({ role: 'staff', cinemaId: cinema.id }).expect(200);
    expect(updated.body.data).toMatchObject({ role: 'staff', cinemaId: cinema.id });

    await expectSessionsRevoked(target.userId, target.sessions);
  });

  it('A12: PATCH quyền từ chối yêu cầu trái phép và giữ nguyên tài khoản đích', async () => {
    const target = await createUserSessions('a12-target@cinema.local', 'A12 Target');
    const admin = await createUserSessions('a12-admin@cinema.local', 'A12 Admin');
    const manager = await createUserSessions('a12-manager@cinema.local', 'A12 Manager');
    const cinemaId = randomUUID();

    await db('cinemas').insert({
      id: cinemaId,
      name: 'Rạp A12',
      city: 'Hồ Chí Minh',
      address: 'Địa chỉ test',
    });
    await db('users').where({ id: admin.userId }).update({ role: 'admin' });
    await db('users').where({ id: manager.userId }).update({ role: 'manager', cinema_id: cinemaId });

    const adminLogin = await request(app).post('/api/auth/login').send(admin.credentials).expect(200);
    const managerLogin = await request(app).post('/api/auth/login').send(manager.credentials).expect(200);
    const adminBearer = `Bearer ${adminLogin.body.accessToken}`;
    const endpoint = `/api/admin/users/${target.userId}/access`;
    const access = { role: 'staff', cinemaId };

    const missingJwt = await request(app).patch(endpoint)
      .set('Origin', ALLOWED_ORIGIN)
      .send(access)
      .expect(401);
    expect(missingJwt.body.error.code).toBe('UNAUTHORIZED');

    for (const bearer of [target.sessions[0].bearer, `Bearer ${managerLogin.body.accessToken}`]) {
      const forbidden = await request(app).patch(endpoint)
        .set('Origin', ALLOWED_ORIGIN)
        .set('Authorization', bearer)
        .send(access)
        .expect(403);
      expect(forbidden.body.error.code).toBe('FORBIDDEN');
    }

    const missingOrigin = await request(app).patch(endpoint)
      .set('Authorization', adminBearer)
      .send(access)
      .expect(403);
    expect(missingOrigin.body.error.code).toBe('FORBIDDEN_ORIGIN');

    const wrongOrigin = await request(app).patch(endpoint)
      .set('Origin', 'https://unlisted.example')
      .set('Authorization', adminBearer)
      .send(access)
      .expect(403);
    expect(wrongOrigin.body.error.code).toBe('FORBIDDEN_ORIGIN');

    const missingUser = await request(app).patch(`/api/admin/users/${randomUUID()}/access`)
      .set('Origin', ALLOWED_ORIGIN)
      .set('Authorization', adminBearer)
      .send(access)
      .expect(404);
    expect(missingUser.body.error.code).toBe('USER_NOT_FOUND');

    const saved = await db('users').where({ id: target.userId }).first('role', 'cinema_id');
    const active = await db('refresh_tokens').where({ user_id: target.userId }).whereNull('revoked_at');
    expect(saved).toEqual({ role: 'customer', cinema_id: null });
    expect(active).toHaveLength(target.sessions.length);
  });
});
