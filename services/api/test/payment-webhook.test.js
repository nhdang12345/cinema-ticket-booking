import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_PATH } from '../src/api-path.js';
import { createApp } from '../src/app.js';
import { createPaymentWebhookRouter } from '../src/modules/payments/router.js';
import { buildApiOpenApi } from '../src/openapi.js';
import { AppError } from '../src/utils/errors.js';

const secret = 'webhook-example-secret';
const path = '/api/payments/webhook';
const event = {
  eventId: randomUUID(),
  type: 'payment.succeeded',
  paymentId: randomUUID(),
  bookingId: randomUUID(),
  amount: 125000,
  currency: 'VND',
  occurredAt: '2026-12-26T03:00:00.000Z',
};
const now = () => Math.floor(Date.now() / 1000);
const sign = (body, timestamp, key = secret) =>
  createHmac('sha256', key).update(`${timestamp}.${body}`).digest('hex');

describe('D4 payment webhook', () => {
  const record = vi.fn();
  const createClient = (options = { secret }) => request(createApp({
    rawRoutes: [[API_BASE_PATH, createPaymentWebhookRouter({ service: { record }, ...options })]],
  }));
  const client = createClient();

  function post(body, { timestamp = now(), signature = sign(body, timestamp), target = client } = {}) {
    return target.post(path).set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', String(timestamp)).set('X-Webhook-Signature', signature).send(body);
  }

  beforeEach(() => {
    record.mockReset();
    record.mockResolvedValue(undefined);
  });

  it('matches the signature vector shared with Payment', () => {
    expect(sign('{"eventId":"demo"}', '1767225600')).toBe('5372e1ce4a9ff51f2ca4d6e04cbbdbf25cdf419cbd32e510bbb099b55503bfee');
  });

  it('records a signed event and verifies the raw bytes rather than re-serialized JSON', async () => {
    const response = await post(JSON.stringify(event, null, 3)).expect(204);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(record).toHaveBeenCalledExactlyOnceWith(event);
  });

  it.each([-290, 290])('accepts a clock difference of %s seconds', async (offset) => {
    await post(JSON.stringify(event), { timestamp: now() + offset }).expect(204);
  });

  it.each([
    ['a stale timestamp', () => ({ timestamp: now() - 310 })],
    ['a future timestamp', () => ({ timestamp: now() + 310 })],
    ['another secret', () => ({ signature: sign(JSON.stringify(event), now(), 'another-example-secret') })],
    ['a changed body', () => ({ signature: sign(JSON.stringify({ ...event, amount: 1 }), now()) })],
    ['a changed timestamp', () => ({ signature: sign(JSON.stringify(event), now() - 60) })],
    ['a short signature', () => ({ signature: 'abcd' })],
    ['a non-hex signature', () => ({ signature: 'z'.repeat(64) })],
    ['a non-numeric timestamp', () => ({ timestamp: 'NaN' })],
  ])('rejects %s', async (_name, options) => {
    const response = await post(JSON.stringify(event), options()).expect(401);
    expect(response.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');
    expect(record).not.toHaveBeenCalled();
  });

  it('rejects unsigned and empty requests', async () => {
    await client.post(path).send(event).expect(401);
    await client.post(path).expect(401);
    expect(record).not.toHaveBeenCalled();
  });

  it('validates the payload only after the signature', async () => {
    expect((await post('{"eventId":').expect(400)).body.error.code).toBe('INVALID_JSON');
    for (const invalid of [
      { ...event, currency: 'USD' }, { ...event, amount: 1.5 }, { ...event, type: 'payment.refunded' },
      { ...event, extra: true }, null,
    ]) {
      expect((await post(JSON.stringify(invalid)).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    }
    await post(JSON.stringify({ padding: 'x'.repeat(11 * 1024) })).expect(413);
    expect(record).not.toHaveBeenCalled();
  });

  it('returns 409 for a conflicting event and 500 when it cannot be stored', async () => {
    record.mockRejectedValueOnce(new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Xung đột'));
    expect((await post(JSON.stringify(event)).expect(409)).body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    record.mockRejectedValueOnce(new Error('database down'));
    await post(JSON.stringify(event)).expect(500);
  });

  it('fails closed without a configured secret', async () => {
    await post(JSON.stringify(event), { target: createClient({ secret: undefined }) }).expect(503);
    expect(record).not.toHaveBeenCalled();
  });

  it('publishes the webhook in the shared OpenAPI document', () => {
    const operation = buildApiOpenApi().paths['/payments/webhook'].post;
    expect(operation.parameters.map(({ name }) => name))
      .toEqual(['X-Webhook-Timestamp', 'X-Webhook-Signature']);
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(['204', '401', '409']));
  });
});
