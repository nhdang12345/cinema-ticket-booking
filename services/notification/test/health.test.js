import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('health check', () => {
  it('GET /health trả về 200 và có request id', async () => {
    const res = await request(createApp({ serviceName: 'notification' })).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'notification' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('GET /health/ready trả về 200 khi CSDL sẵn sàng', async () => {
    const app = createApp({ serviceName: 'notification', readinessCheck: async () => {} });
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(200);
  });

  it('GET /health/ready trả về 503 khi CSDL lỗi', async () => {
    const app = createApp({
      serviceName: 'notification',
      readinessCheck: async () => {
        throw new Error('db down');
      },
    });
    const res = await request(app).get('/health/ready');
    expect(res.status).toBe(503);
  });

  it('đường dẫn không tồn tại trả về 404 theo format lỗi chung', async () => {
    const res = await request(createApp()).get('/khong-ton-tai');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('body quá lớn trả về 413', async () => {
    const big = { data: 'x'.repeat(200 * 1024) };
    const res = await request(createApp()).post('/health').send(big);
    expect(res.status).toBe(413);
  });

  it('nén response khi client hỗ trợ gzip', async () => {
    const app = createApp({ routes: [['/big', (req, res) => res.json({ data: 'x'.repeat(5000) })]] });
    const res = await request(app).get('/big').set('Accept-Encoding', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
  });
});