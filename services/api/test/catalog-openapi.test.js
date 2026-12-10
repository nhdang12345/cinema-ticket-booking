import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { buildCatalogOpenApi } from '../src/modules/catalog/openapi.js';
import { buildCinemaOpenApi } from '../src/modules/cinemas/openapi.js';
import { calculateSeatSubtotal } from '../src/modules/catalog/pricing.js';
import * as s from '../src/modules/catalog/schemas.js';

const examples = JSON.parse(await readFile(new URL('../../../docs/tv2/api-examples.json', import.meta.url), 'utf8'));

describe('B4 published contract', () => {
  it('đặc tả đã lưu khớp schema/generator', async () => {
    const saved = await readFile(new URL('../../../docs/tv2/openapi-b4.json', import.meta.url), 'utf8');
    expect(saved).toBe(`${JSON.stringify(buildCatalogOpenApi(), null, 2)}\n`);
  });
  it('B3 và B4 có thể ghép paths/operationId mà không ghi đè endpoint', () => {
    const b3 = buildCinemaOpenApi();
    const b4 = buildCatalogOpenApi();
    expect(b4.openapi).toBe('3.1.0');
    const entries = [...Object.entries(b3.paths), ...Object.entries(b4.paths)];
    expect(new Set(entries.map(([path]) => path)).size).toBe(entries.length);
    const operations = entries.flatMap(([, methods]) => Object.values(methods));
    expect(new Set(operations.map((op) => op.operationId)).size).toBe(operations.length);
    expect(b4.components.securitySchemes).toEqual(b3.components.securitySchemes);
  });
  it('24 operation B4 có schema/envelope, admin security và quyền đúng', () => {
    const document = buildCatalogOpenApi();
    let count = 0;
    for (const [path, methods] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        count++;
        const admin = path.startsWith('/admin/');
        expect(operation.security).toEqual(admin ? [{ bearerAuth: [] }] : []);
        expect(operation['x-reject-unknown-query']).toBe(true);
        if (admin) {
          expect(operation['x-roles']).toEqual(['admin']);
          expect(operation.responses).toHaveProperty('401');
          expect(operation.responses).toHaveProperty('403');
        }
        const status = method === 'post' ? 201 : method === 'delete' ? 204 : 200;
        const success = operation.responses[status];
        expect(success.headers).toHaveProperty('x-request-id');
        if (status === 204) expect(success.content).toBeUndefined();
        else expect(success.content['application/json'].schema.required).toContain('data');
        if (['post', 'patch'].includes(method)) {
          const body = operation.requestBody.content['application/json'].schema;
          expect(body.additionalProperties).toBe(false);
          if (method === 'patch') expect(body.minProperties).toBe(1);
        }
      }
    }
    expect(count).toBe(24);
    expect(document.paths).not.toHaveProperty('/showtimes');
  });
  it('schema quảng bá filter B6 cho public, giữ phạm vi admin', () => {
    const parameters = buildCatalogOpenApi().paths['/movies'].get.parameters;
    expect(parameters.map((p) => p.name)).toEqual(['page', 'pageSize', 'sort', 'q', 'genreId',
      'cinemaId', 'date', 'format', 'timeFrom', 'timeTo']);
    const operation = buildCatalogOpenApi().paths['/movies'].get;
    expect(operation.description).toContain('timeFrom < timeTo');
    expect(buildCatalogOpenApi().paths['/admin/movies'].get.parameters.map((p) => p.name))
      .toEqual(['page', 'pageSize', 'sort', 'q', 'genreId', 'isActive']);
    expect(parameters.find((p) => p.name === 'pageSize').schema).toMatchObject({ default: '20' });
    const body = buildCatalogOpenApi().paths['/admin/movies'].post.requestBody.content['application/json'].schema;
    expect(body.properties.genreIds).toMatchObject({ minItems: 1, maxItems: 10, uniqueItems: true });
  });
  it.each([
    ['genreCreateRequest', s.genreCreate], ['movieCreateRequest', s.movieCreate],
    ['priceRuleCreateRequest', s.priceRuleCreate], ['comboCreateRequest', s.comboCreate],
    ['genreList', s.listDto(s.genreDto)], ['movieList', s.listDto(s.movieListDto)],
    ['movieDetail', s.detailDto(s.movieDto)], ['comboList', s.listDto(s.comboDto)],
    ['priceRuleDetail', s.detailDto(s.priceRuleDto)],
    ['movieSearchQuery', s.publicMovieQuery],
  ])('JSON mẫu %s thực sự được schema chấp nhận', (name, schema) => {
    expect(schema.safeParse(examples[name]).success).toBe(true);
  });
  it('ví dụ tính giá theo đúng helper', () => {
    expect(calculateSeatSubtotal(examples.seatSubtotalInput)).toBe(examples.seatSubtotal);
  });
});
