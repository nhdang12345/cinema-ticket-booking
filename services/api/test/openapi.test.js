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

  it('includes A5 and A8 auth operations in the shared API document', async () => {
    const { body } = await request(app).get('/api/openapi.json').expect(200);
    const operations = [
      ['/auth/register', 'post', []],
      ['/auth/logout-all', 'post', [{ bearerAuth: [] }]],
      ['/auth/change-password', 'post', [{ bearerAuth: [] }]],
      ['/admin/users', 'get', [{ bearerAuth: [] }]],
      ['/admin/users/{userId}/access', 'patch', [{ bearerAuth: [] }]],
      ['/admin/users/{userId}/lock', 'patch', [{ bearerAuth: [] }]],
      ['/admin/users/{userId}/unlock', 'patch', [{ bearerAuth: [] }]],
    ];

    expect(body.servers).toEqual([{ url: '/api' }]);

    for (const [path, method, security] of operations) {
      expect(body.paths[path]?.[method]?.security).toEqual(security);
      expect(body.paths[`/api${path}`]).toBeUndefined();
    }

    expect(body.tags).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Auth' }),
      expect.objectContaining({ name: 'Admin Users' }),
    ]));
    expect(body.components.securitySchemes.bearerAuth).toBeDefined();
    expect(body.components.parameters.Origin).toBeDefined();
    expect(body.components.responses.ClearSession).toBeDefined();
    expect(body.components.responses.ApiError).toBeDefined();
    expect(body.components.schemas.NewPassword).toBeDefined();
    expect(body.components.schemas.UpdateUserAccess).toBeDefined();
    expect(body.components.schemas.AdminUser.properties.lockedAt).toBeDefined();

    const queryNames = body.paths['/admin/users'].get.parameters.map(({ name }) => name);
    expect(queryNames).toEqual(expect.arrayContaining([
      'page', 'pageSize', 'q', 'role', 'cinemaId', 'status',
    ]));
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
