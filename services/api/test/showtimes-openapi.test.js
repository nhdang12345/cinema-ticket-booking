import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { buildCinemaOpenApi } from '../src/modules/cinemas/openapi.js';
import { buildCatalogOpenApi } from '../src/modules/catalog/openapi.js';
import { buildShowtimeOpenApi } from '../src/modules/showtimes/openapi.js';
import * as s from '../src/modules/showtimes/schemas.js';

const examples = JSON.parse(await readFile(new URL('../../../docs/tv2/api-examples.json', import.meta.url), 'utf8'));

describe('B5 OpenAPI and examples', () => {
  it('đặc tả đã lưu khớp generator, cũng được kiểm tra qua npm test trong CI', async () => {
    const saved = await readFile(new URL('../../../docs/tv2/openapi-b5.json', import.meta.url), 'utf8');
    expect(saved).toBe(`${JSON.stringify(buildShowtimeOpenApi(), null, 2)}\n`);
  });
  it('ghép B3/B4/B5 không trùng path hoặc operationId', () => {
    const documents = [buildCinemaOpenApi(), buildCatalogOpenApi(), buildShowtimeOpenApi()];
    const entries = documents.flatMap((document) => Object.entries(document.paths));
    expect(new Set(entries.map(([path]) => path)).size).toBe(entries.length);
    const operations = entries.flatMap(([, methods]) => Object.values(methods));
    expect(new Set(operations.map((operation) => operation.operationId)).size).toBe(operations.length);
    expect(documents[2].components.securitySchemes).toEqual(documents[0].components.securitySchemes);
  });
  it('9 operation có đúng security/envelope/params và schema ghi', () => {
    const document = buildShowtimeOpenApi();
    const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, operation]) => ({ path, method, operation })));
    expect(operations).toHaveLength(9);
    for (const { path, method, operation } of operations) {
      const admin = path.startsWith('/admin/');
      expect(operation.security).toEqual(admin ? [{ bearerAuth: [] }] : []);
      expect(operation['x-reject-unknown-query']).toBe(true);
      if (admin) {
        expect(operation['x-roles']).toEqual(['admin', 'manager']);
        expect(operation.responses).toHaveProperty('401');
        expect(operation.responses).toHaveProperty('403');
      }
      expect(operation.parameters.filter((parameter) => parameter.in === 'path')).toHaveLength(path.includes('{id}') ? 1 : 0);
      const code = method === 'post' ? 201 : method === 'delete' ? 204 : 200;
      const success = operation.responses[code];
      expect(success.headers).toHaveProperty('x-request-id');
      if (code === 204) expect(success.content).toBeUndefined();
      else expect(success.content['application/json'].schema.required).toContain('data');
      if (['post', 'patch'].includes(method)) {
        expect(operation.requestBody.content['application/json'].schema.additionalProperties).toBe(false);
      }
    }
    expect(document.paths['/showtimes'].get.operationId).toBe('listShowtimes');
  });
  it('quảng bá filter B6 đúng phạm vi và không nhận field do server tính', () => {
    const paths = buildShowtimeOpenApi().paths;
    expect(paths['/admin/showtimes'].get.parameters.map((parameter) => parameter.name))
      .toEqual(['page', 'pageSize', 'sort', 'cinemaId', 'date', 'format', 'timeFrom', 'timeTo', 'movieId', 'roomId', 'status']);
    expect(paths['/showtimes'].get.parameters.map((parameter) => parameter.name))
      .toEqual(['page', 'pageSize', 'sort', 'cinemaId', 'date', 'format', 'timeFrom', 'timeTo', 'movieId']);
    expect(paths['/showtimes'].get.description).toContain('timeFrom < timeTo');
    const create = paths['/admin/showtimes'].post.requestBody.content['application/json'].schema;
    expect(create.required).toEqual(['movieId', 'roomId', 'format', 'startsAt']);
    expect(create.properties).not.toHaveProperty('endsAt');
    expect(paths['/admin/showtimes/{id}'].patch.requestBody.content['application/json'].schema.minProperties).toBe(1);
  });
  it.each([
    ['showtimeCreateRequest', s.showtimeCreate], ['showtimeUpdateRequest', s.showtimePatch], ['showtimePublishRequest', s.statusPatch],
    ['showtimeCreated', s.detailDto(s.showtimeDetailDto)], ['showtimeDetail', s.detailDto(s.showtimeDetailDto)],
    ['seatMap', s.detailDto(s.seatMapDto)],
    ['showtimeList', s.listDto],
    ['showtimeSearchQuery', s.publicQuery], ['adminShowtimeSearchQuery', s.adminQuery],
  ])('JSON mẫu %s phù hợp schema', (name, schema) => {
    expect(schema.safeParse(examples[name]).success).toBe(true);
  });
});
