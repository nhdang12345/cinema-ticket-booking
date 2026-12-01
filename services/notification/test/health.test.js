import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /health', () => {
  const app = createApp({ serviceName: 'notification' });

  it('trả về 200 và trạng thái ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'notification' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('trả về 404 với đường dẫn không tồn tại', async () => {
    const res = await request(app).get('/khong-ton-tai');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
