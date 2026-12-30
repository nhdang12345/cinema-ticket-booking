import { describe, expect, it } from 'vitest';
import { buildApiOpenApi } from '../src/openapi.js';
import { buildHoldOpenApi } from '../src/modules/holds/openapi.js';
import * as s from '../src/modules/holds/schemas.js';

const document = buildHoldOpenApi();
const availability = document.paths['/showtimes/{id}/seat-availability'].get;
const create = document.paths['/showtimes/{id}/holds'].post;
const release = document.paths['/holds/{id}'].delete;
const operations = [availability, create, release];
const example = (part) => part.content['application/json'].example;
const parameter = (operation, name) => operation.parameters.find((item) => item.name === name);

describe('D5 OpenAPI', () => {
  it('có đúng ba operation, tag và quyền truy cập', () => {
    expect(Object.values(document.paths).flatMap((methods) => Object.keys(methods))).toEqual(['get', 'post', 'delete']);
    expect(operations.map((operation) => operation.operationId))
      .toEqual(['getSeatAvailability', 'createSeatHold', 'releaseSeatHold']);
    expect(availability.security).toEqual([]);
    for (const operation of [create, release]) expect(operation.security).toEqual([{}, { bearerAuth: [] }]);
    for (const operation of operations) {
      expect(operation.tags).toEqual([document.tags[0].name]);
      expect(operation['x-reject-unknown-query']).toBe(true);
      expect(parameter(operation, 'id')).toMatchObject({ in: 'path', required: true });
    }
  });

  it.each([
    ['getSeatAvailability', availability, ['200', '400', '404', '429', '500']],
    ['createSeatHold', create, ['201', '400', '401', '403', '404', '409', '413', '422', '429', '500']],
    ['releaseSeatHold', release, ['204', '400', '401', '404', '409', '429', '500']],
  ])('%s khai báo đủ status và header', (_name, operation, statuses) => {
    expect(Object.keys(operation.responses)).toEqual(statuses);
    for (const [status, response] of Object.entries(operation.responses)) {
      expect(response.headers).toHaveProperty('x-request-id');
      // 413 và hạn mức chung phát sinh trước khi vào route.
      if (!['413', '429'].includes(status)) expect(response.headers['Cache-Control'].schema.const).toBe('no-store');
    }
  });

  it.each([
    [create, 409, ['SEAT_UNAVAILABLE', 'SHOWTIME_NOT_BOOKABLE', 'PRICE_RULE_MISSING', 'IDEMPOTENCY_CONFLICT']],
    [create, 422, ['ORPHAN_SEAT']],
    [create, 429, ['RATE_LIMITED']],
    [release, 409, ['INVALID_HOLD_STATE']],
  ])('mô tả lỗi nêu đủ mã (%#)', (operation, status, codes) => {
    for (const code of codes) expect(operation.responses[status].description).toContain(code);
  });

  it('mỗi response lỗi có ví dụ đúng envelope', () => {
    for (const operation of operations) {
      for (const [status, response] of Object.entries(operation.responses)) {
        if (Number(status) < 400) continue;
        const examples = Object.entries(response.content['application/json'].examples);
        expect(examples.length).toBeGreaterThan(0);
        for (const [code, { value }] of examples) {
          expect(value).toEqual({ error: { code, message: expect.any(String) } });
        }
      }
    }
  });

  it('header bắt buộc và path id có ví dụ hợp lệ', () => {
    const key = parameter(create, 'Idempotency-Key');
    const token = parameter(release, 'X-Hold-Token');
    expect(key).toMatchObject({ in: 'header', required: true });
    expect(token).toMatchObject({ in: 'header', required: true });
    expect(s.idempotencyKey.safeParse(key.example).success).toBe(true);
    expect(s.holdToken.safeParse(token.example).success).toBe(true);
    for (const operation of operations) {
      expect(s.idParams.safeParse({ id: parameter(operation, 'id').example }).success).toBe(true);
    }
  });

  it('ví dụ request/response phù hợp schema Zod', () => {
    expect(s.holdCreate.safeParse(example(create.requestBody)).success).toBe(true);
    expect(s.detailDto(s.holdDto).safeParse(example(create.responses[201])).success).toBe(true);
    expect(s.detailDto(s.availabilityDto).safeParse(example(availability.responses[200])).success).toBe(true);
    expect(release.responses[204].content).toBeUndefined();
  });

  it('body giới hạn 1–8 ghế không trùng và từ chối field lạ', () => {
    const { schema } = create.requestBody.content['application/json'];
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.seatIds).toMatchObject({ minItems: 1, maxItems: 8, uniqueItems: true });
  });

  it('nằm trong tài liệu chung, không trùng operationId, dùng chung bearer scheme', () => {
    const merged = buildApiOpenApi();
    for (const [path, methods] of Object.entries(document.paths)) expect(merged.paths[path]).toEqual(methods);
    const ids = Object.values(merged.paths).flatMap((methods) => Object.values(methods).map((item) => item.operationId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(merged.components.securitySchemes.bearerAuth).toEqual(document.components.securitySchemes.bearerAuth);
    // Fragment không dùng $ref nên không phụ thuộc components của module khác.
    expect(JSON.stringify(document.paths)).not.toContain('"$ref"');
  });
});
