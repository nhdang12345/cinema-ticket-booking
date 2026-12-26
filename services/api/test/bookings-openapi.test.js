import { describe, expect, it } from 'vitest';
import { buildBookingOpenApi } from '../src/modules/bookings/openapi.js';
import * as s from '../src/modules/bookings/schemas.js';

const document = buildBookingOpenApi();
const create = document.paths['/bookings'].post;
const pay = document.paths['/bookings/{id}/payment-sessions'].post;
const operations = [create, pay];
const example = (part) => part.content['application/json'].example;
const parameter = (operation, name) => operation.parameters.find((item) => item.name === name);

describe('D6 OpenAPI', () => {
  it('có đúng hai operation, tag và quyền truy cập', () => {
    expect(Object.values(document.paths).flatMap((methods) => Object.keys(methods))).toEqual(['post', 'post']);
    expect(operations.map((operation) => operation.operationId)).toEqual(['createBooking', 'createPaymentSession']);
    for (const operation of operations) {
      expect(operation.tags).toEqual([document.tags[0].name]);
      expect(operation.security).toEqual([{}, { bearerAuth: [] }]);
      expect(operation['x-reject-unknown-query']).toBe(true);
    }
  });

  it.each([
    ['createBooking', create, ['201', '400', '401', '403', '404', '409', '413', '429', '500']],
    ['createPaymentSession', pay, ['201', '400', '401', '403', '404', '409', '413', '429', '500', '503']],
  ])('%s khai báo đủ status và header', (_name, operation, statuses) => {
    expect(Object.keys(operation.responses)).toEqual(statuses);
    for (const [status, response] of Object.entries(operation.responses)) {
      expect(response.headers).toHaveProperty('x-request-id');
      if (!['413', '429'].includes(status)) expect(response.headers['Cache-Control'].schema.const).toBe('no-store');
    }
  });

  it('mô tả 409 nêu đủ mã và mỗi lỗi có ví dụ đúng envelope', () => {
    for (const code of ['HOLD_EXPIRED', 'INVALID_HOLD_STATE', 'IDEMPOTENCY_CONFLICT', 'SHOWTIME_NOT_BOOKABLE']) {
      expect(create.responses[409].description).toContain(code);
    }
    expect(pay.responses[409].description).toContain('PAYMENT_WINDOW_CLOSED');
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

  it('ví dụ header, request và response phù hợp schema Zod', () => {
    expect(parameter(create, 'X-Hold-Token').required).toBe(true);
    expect(parameter(pay, 'X-Hold-Token').required).toBe(false);
    expect(s.holdToken.safeParse(parameter(create, 'X-Hold-Token').example).success).toBe(true);
    expect(s.idempotencyKey.safeParse(parameter(create, 'Idempotency-Key').example).success).toBe(true);
    expect(s.idParams.safeParse({ id: parameter(pay, 'id').example }).success).toBe(true);
    expect(s.bookingCreate.safeParse(example(create.requestBody)).success).toBe(true);
    expect(s.emptyBody.safeParse(example(pay.requestBody)).success).toBe(true);
    const { data } = s.dataDto(s.bookingDetailDto).parse(example(create.responses[201]));
    expect(s.bookingCode.safeParse(data.bookingCode).success).toBe(true);
    expect(s.dataDto(s.paymentSessionDto).safeParse(example(pay.responses[201])).success).toBe(true);
  });

  it('không dùng $ref nên không phụ thuộc components của module khác', () => {
    expect(JSON.stringify(document.paths)).not.toContain('"$ref"');
  });
});
