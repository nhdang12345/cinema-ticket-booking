import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { API_BASE_PATH } from '../src/api-path.js';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createAuthRouter } from '../src/modules/auth/auth.routes.js';

const ALLOWED_ORIGIN = 'http://localhost:5173';
const OTHER_ORIGIN = 'https://other.example';
const config = parseEnv({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://localhost/cinema_test',
  JWT_ACCESS_SECRET: 'a7-test-secret-only-at-least-32-bytes',
  JWT_ISSUER: 'cinema-test',
  JWT_AUDIENCE: 'cinema-web-test',
  CORS_ORIGINS: ALLOWED_ORIGIN,
  TRUST_PROXY: '0',
});

describe('A7: middleware bảo mật', () => {
  it('Helmet đặt nosniff và tắt header X-Powered-By', async () => {
    const response = await request(createApp()).get('/health').expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS preflight cho origin hợp lệ và từ chối origin ngoài danh sách', async () => {
    const app = createApp({ config });
    const preflight = (origin) => request(app).options('/api/auth/refresh')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    const allowed = await preflight(ALLOWED_ORIGIN).expect(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    expect(allowed.headers['access-control-allow-methods'].split(',')).toContain('POST');
    expect(allowed.headers['access-control-allow-headers']).toBe('content-type');

    const denied = await preflight(OTHER_ORIGIN).expect(403);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    expect(denied.body.error.code).toBe('FORBIDDEN_ORIGIN');
  });

  it.each(['refresh', 'logout'])('route %s từ chối request thiếu Origin', async (action) => {
    const app = createApp({
      config,
      routes: [[API_BASE_PATH + '/auth', createAuthRouter({ config })]],
    });

    const response = await request(app).post('/api/auth/' + action).expect(403);
    expect(response.body.error.code).toBe('FORBIDDEN_ORIGIN');
  });

  it('giới hạn toàn cục vẫn áp dụng cho đường dẫn có tiền tố /health', async () => {
    const app = createApp({ config: { ...config, RATE_LIMIT_MAX: 2 } });
    const client = request(app);

    await client.get('/health').expect(200);
    await client.get('/health/ready').expect(200);
    await client.get('/health-info').expect(404);
    await client.get('/health-info').expect(404);
    const limited = await client.get('/health-info').expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    await client.get('/health').expect(200);
    await client.get('/health/ready').expect(200);
  });

  it('JSON sai cú pháp vẫn được tính vào giới hạn toàn cục', async () => {
    const app = createApp({ config: { ...config, RATE_LIMIT_MAX: 1 } });
    const malformed = () => request(app).post('/api/example')
      .set('Content-Type', 'application/json')
      .send('{"data":');

    const response = await malformed().expect(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
    const limited = await malformed().expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('áp dụng giới hạn JSON 10 KB cho Auth và 100 KB cho route thường', async () => {
    const router = Router();
    router.post(['/api/auth/example', '/api/example'], (_req, res) => res.sendStatus(204));
    const client = request(createApp({ config, routes: [['/', router]] }));
    const mediumPayload = { data: 'x'.repeat(12 * 1024) };

    const auth = await client.post('/api/auth/example').send(mediumPayload).expect(413);
    expect(auth.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    await client.post('/api/example').send(mediumPayload).expect(204);

    const api = await client.post('/api/example').send({ data: 'x'.repeat(105 * 1024) }).expect(413);
    expect(api.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
