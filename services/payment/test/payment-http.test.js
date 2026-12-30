import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { apiBasePath, createPaymentRouter } from '../src/router.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const signToken = (audience, scope) => new SignJWT({ scope }).setProtectedHeader({ alg: 'EdDSA' })
  .setIssuer('cinema-core').setAudience(audience).setIssuedAt().setExpirationTime('60s').sign(privateKey);
const authorization = `Bearer ${await signToken('cinema-payment', 'payments:create')}`;
const config = {
  SERVICE_AUTH_PUBLIC_KEY: publicKey,
  PAYMENT_API_KEY: 'payment-example-key-for-unit-test',
  PAYMENT_PUBLIC_URL: 'https://payment.example.test',
  PAYMENT_RETURN_URL: 'https://cinema.example.test/payment/result',
};
const input = {
  bookingId: randomUUID(),
  amount: 125000,
  currency: 'VND',
  expiresAt: '2099-01-01T10:00:00.000Z',
};
const checkoutToken = randomBytes(32).toString('base64url');
const session = { ...input, paymentId: randomUUID(), status: 'pending', checkoutToken };
const sessionPath = '/api/internal/payment-sessions';
const refundPath = `/api/internal/payments/${session.paymentId}/refunds`;
const refundInput = { bookingId: input.bookingId, reason: 'Khách hủy vé' };
const refundAuthorization = `Bearer ${await signToken('cinema-payment', 'payments:refund')}`;
const checkoutPath = `/api/checkout/${checkoutToken}`;

function setup({ status = 'pending' } = {}) {
  const store = {
    createSession: vi.fn().mockResolvedValue(session),
    getSession: vi.fn().mockResolvedValue({ ...session, status }),
    finishSession: vi.fn().mockResolvedValue({ ...session, status: 'succeeded' }),
    refundPayment: vi.fn().mockResolvedValue({
      paymentId: session.paymentId,
      bookingId: input.bookingId,
      status: 'refunded',
      refundedAt: '2026-12-26T10:00:00.000Z',
    }),
  };
  const app = createApp({ routes: [[apiBasePath, createPaymentRouter({ store, config })]] });
  return { client: request(app), store };
}

function createRequest(client) {
  return client.post(sessionPath).set('X-Service-Api-Key', config.PAYMENT_API_KEY)
    .set('Authorization', authorization).set('Idempotency-Key', 'test:payment:01');
}

function refundRequest(client, path = refundPath) {
  return client.post(path).set('X-Service-Api-Key', config.PAYMENT_API_KEY)
    .set('Authorization', refundAuthorization).set('Idempotency-Key', 'refund:01');
}

describe('D3 payment HTTP routes', () => {
  it('creates a payment session and builds the checkout URL from service configuration', async () => {
    const { client, store } = setup();
    const response = await createRequest(client).set('Host', 'untrusted.example.test')
      .send(input).expect(201);
    expect(store.createSession).toHaveBeenCalledWith(input, 'test:payment:01');
    expect(response.body).toEqual({
      data: {
        paymentId: session.paymentId,
        checkoutUrl: config.PAYMENT_PUBLIC_URL + checkoutPath,
        expiresAt: input.expiresAt,
      },
    });
  });

  it('requires the service API key and validates idempotency key and VND payload', async () => {
    const { client, store } = setup();
    await client.post(sessionPath).send(input).expect(401);
    await createRequest(client).set('X-Service-Api-Key', 'incorrect').send(input).expect(401);
    await client.post(sessionPath).set('X-Service-Api-Key', config.PAYMENT_API_KEY)
      .set('Authorization', authorization).send(input).expect(400);
    await createRequest(client).set('Idempotency-Key', 'contains space').send(input).expect(400);
    await createRequest(client).send({ ...input, amount: 12.5 }).expect(400);
    await createRequest(client).send({ ...input, currency: 'USD' }).expect(400);
    expect(store.createSession).not.toHaveBeenCalled();
  });

  it('requires a service token for this audience and scope', async () => {
    const { client, store } = setup();
    await client.post(sessionPath).set('X-Service-Api-Key', config.PAYMENT_API_KEY)
      .set('Idempotency-Key', 'test:payment:01').send(input).expect(401);
    const send = async (audience, scope) => createRequest(client)
      .set('Authorization', `Bearer ${await signToken(audience, scope)}`).send(input);
    expect((await send('cinema-notification', 'payments:create')).status).toBe(401);
    const forbidden = await send('cinema-payment', 'payments:refund');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(store.createSession).not.toHaveBeenCalled();
  });

  it('propagates an idempotency conflict in the shared JSON error format', async () => {
    const { client, store } = setup();
    store.createSession.mockRejectedValue(Object.assign(new Error('Khóa đã được sử dụng'), {
      status: 409,
      code: 'IDEMPOTENCY_CONFLICT',
    }));
    const response = await createRequest(client).send(input).expect(409);
    expect(response.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('renders the form with a private cache policy only for a valid checkout token', async () => {
    const { client, store } = setup();
    await client.get('/api/checkout/invalid-token').expect(404);
    expect(store.getSession).not.toHaveBeenCalled();
    const response = await client.get(checkoutPath).expect('Content-Type', /html/).expect(200);
    expect(response.text).toMatch(/<form\b/);
    expect(response.text).toContain('value="succeeded"');
    expect(response.text).toContain('value="failed"');
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['content-security-policy'].split(';')).toContain(
      "form-action 'self' https://cinema.example.test",
    );
  });

  it('removes the submit form once the session is terminal', async () => {
    const { client } = setup({ status: 'expired' });
    const response = await client.get(checkoutPath).expect(200);
    expect(response.text).not.toMatch(/<form\b/);
  });

  it('requires a same-origin form submission and redirects to the configured result page', async () => {
    const { client, store } = setup();
    await client.post(checkoutPath).type('form').send({ result: 'succeeded' }).expect(403);
    await client.post(checkoutPath).set('Origin', 'https://elsewhere.example.test')
      .type('form').send({ result: 'succeeded' }).expect(403);
    await client.post(checkoutPath).set('Origin', config.PAYMENT_PUBLIC_URL)
      .send({ result: 'succeeded' }).expect(415);
    await client.post(checkoutPath).set('Origin', config.PAYMENT_PUBLIC_URL)
      .type('form').send({ result: 'invalid' }).expect(400);
    expect(store.finishSession).not.toHaveBeenCalled();

    const response = await client.post(checkoutPath).set('Origin', config.PAYMENT_PUBLIC_URL)
      .type('form').send({ result: 'succeeded' }).expect(303);
    expect(store.finishSession).toHaveBeenCalledExactlyOnceWith(checkoutToken, 'succeeded');
    expect(response.headers.location).toBe(`${config.PAYMENT_RETURN_URL}?bookingId=${input.bookingId}`);
  });

  it('publishes the checkout and session operations in OpenAPI', async () => {
    const { client } = setup();
    const response = await client.get('/api/openapi.json').expect(200);
    expect(response.body.openapi).toBe('3.1.0');
    expect(response.body.servers).toEqual([{ url: '/api' }]);
    expect(response.body.paths['/internal/payment-sessions'].post.responses['201']).toBeDefined();
    expect(response.body.paths['/checkout/{checkoutToken}'].post.responses['303']).toBeDefined();
  });

  it('accepts a same-origin browser form with a null Origin under no-referrer', async () => {
    const { client, store } = setup();
    await client.post(checkoutPath).set('Origin', 'null').set('Sec-Fetch-Site', 'cross-site')
      .type('form').send({ result: 'succeeded' }).expect(403);
    expect(store.finishSession).not.toHaveBeenCalled();
    await client.post(checkoutPath).set('Origin', 'null').set('Sec-Fetch-Site', 'same-origin')
      .type('form').send({ result: 'succeeded' }).expect(303);
    expect(store.finishSession).toHaveBeenCalledExactlyOnceWith(checkoutToken, 'succeeded');
  });
});

describe('Hoàn tiền qua HTTP', () => {
  it('trả kết quả hoàn tiền và không cho lưu cache', async () => {
    const { client, store } = setup();
    const response = await refundRequest(client).send(refundInput).expect(200);
    expect(store.refundPayment).toHaveBeenCalledExactlyOnceWith(session.paymentId, refundInput);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      data: {
        paymentId: session.paymentId,
        bookingId: input.bookingId,
        status: 'refunded',
        refundedAt: '2026-12-26T10:00:00.000Z',
      },
    });
  });

  it('yêu cầu API key, token đúng audience và scope payments:refund', async () => {
    const { client, store } = setup();
    await client.post(refundPath).send(refundInput).expect(401);
    await refundRequest(client).set('X-Service-Api-Key', 'incorrect').send(refundInput).expect(401);
    await refundRequest(client)
      .set('Authorization', `Bearer ${await signToken('cinema-notification', 'payments:refund')}`)
      .send(refundInput).expect(401);
    const forbidden = await refundRequest(client).set('Authorization', authorization)
      .send(refundInput).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(store.refundPayment).not.toHaveBeenCalled();
  });

  it('từ chối Idempotency-Key hoặc body không hợp lệ', async () => {
    const { client, store } = setup();
    await client.post(refundPath).set('X-Service-Api-Key', config.PAYMENT_API_KEY)
      .set('Authorization', refundAuthorization).send(refundInput).expect(400);
    await refundRequest(client).set('Idempotency-Key', 'contains space').send(refundInput).expect(400);
    await refundRequest(client).expect(400);
    for (const change of [
      { bookingId: 'invalid' }, { reason: '' }, { reason: 'a'.repeat(201) }, { amount: 1000 },
    ]) {
      const response = await refundRequest(client).send({ ...refundInput, ...change }).expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(store.refundPayment).not.toHaveBeenCalled();
    await refundRequest(client).send({ ...refundInput, reason: 'a'.repeat(200) }).expect(200);
  });

  it('trả 404 khi không có thanh toán khớp và giữ mã lỗi 409 từ store', async () => {
    const { client, store } = setup();
    await refundRequest(client, '/api/internal/payments/invalid/refunds').send(refundInput).expect(404);
    expect(store.refundPayment).not.toHaveBeenCalled();

    store.refundPayment.mockResolvedValueOnce(null);
    const missing = await refundRequest(client).send(refundInput).expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    store.refundPayment.mockRejectedValueOnce(Object.assign(new Error('Không thể hoàn tiền'), {
      status: 409,
      code: 'PAYMENT_NOT_REFUNDABLE',
    }));
    const conflict = await refundRequest(client).send(refundInput).expect(409);
    expect(conflict.body.error.code).toBe('PAYMENT_NOT_REFUNDABLE');
  });

  it('công bố thao tác hoàn tiền trong OpenAPI', async () => {
    const { client } = setup();
    const response = await client.get('/api/openapi.json').expect(200);
    const operation = response.body.paths['/internal/payments/{paymentId}/refunds'].post;
    expect(Object.keys(operation.responses)).toEqual(['200', '400', '401', '403', '404', '409', '413', '500']);
  });
});
