import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { API_BASE_PATH } from '../src/api-path.js';
import { createOpenApiRouter } from '../src/openapi-router.js';

describe('OpenAPI routes', () => {
  const app = createApp({ routes: [[API_BASE_PATH, createOpenApiRouter()]] });

  it('serves one OpenAPI 3.1 document for the API mounted under /api', async () => {
    const { body } = await request(app).get('/api/openapi.json').expect('Content-Type', /json/).expect(200);

    expect(body.openapi).toBe('3.1.0');
    expect(body.servers).toEqual([{ url: '/api' }]);
    expect(body.paths['/cinemas'].get.operationId).toBe('listCinemas');
    expect(body.paths['/movies'].get.operationId).toBe('listMovies');
    expect(body.paths['/showtimes'].get.operationId).toBe('listShowtimes');
    expect(body.paths['/admin/showtimes'].post.security).toEqual([{ bearerAuth: [] }]);
    expect(body.components.responses.ApiError).toBeDefined();
  });

  it('serves Swagger and its configuration from the API origin', async () => {
    await request(app).get('/api/docs').expect('Location', '/api/docs/').expect(301);
    const page = await request(app).get('/api/docs/').expect('Content-Type', /html/).expect(200);
    const init = await request(app).get('/api/docs/swagger-ui-init.js').expect(200);

    expect(page.text).toContain('./swagger-ui-init.js');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect(init.text).toContain('../openapi.json');
    await request(app).get('/api/docs/swagger-ui-bundle.js').expect('Content-Type', /javascript/).expect(200);
  });
});
