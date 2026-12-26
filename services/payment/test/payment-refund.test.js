import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as refundMigration from '../migrations/202612260002_add_payment_refunds.js';
import { createApp } from '../src/app.js';
import { openPaymentDatabase } from '../src/db.js';
import { createPaymentStore } from '../src/payment-store.js';
import { apiBasePath, createPaymentRouter } from '../src/router.js';

const databaseUrl = process.env.DATABASE_URL_TEST;
const schema = `payment_test_${randomUUID().replaceAll('-', '')}`;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const config = {
  SERVICE_AUTH_PUBLIC_KEY: publicKey,
  PAYMENT_API_KEY: 'payment-example-key-for-unit-test',
  PAYMENT_PUBLIC_URL: 'https://payment.example.test',
  PAYMENT_RETURN_URL: 'https://cinema.example.test/payment/result',
};

describe.skipIf(!databaseUrl)('Hoàn tiền với PostgreSQL', () => {
  let db;
  let store;
  let client;
  let authorization;

  beforeAll(async () => {
    if (new URL(databaseUrl).pathname !== '/cinema_test') {
      throw new Error('DATABASE_URL_TEST must point to cinema_test');
    }
    db = await openPaymentDatabase(databaseUrl, schema);
    store = createPaymentStore(db);
    client = request(createApp({ routes: [[apiBasePath, createPaymentRouter({ store, config })]] }));
    authorization = `Bearer ${await new SignJWT({ scope: 'payments:refund' })
      .setProtectedHeader({ alg: 'EdDSA' }).setIssuer('cinema-core').setAudience('cinema-payment')
      .setIssuedAt().setExpirationTime('60s').sign(privateKey)}`;
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.raw('drop schema ?? cascade', [schema]);
    } finally {
      await db.destroy();
    }
  });

  async function createPayment(result) {
    const session = await store.createSession({
      bookingId: randomUUID(),
      amount: 120000,
      currency: 'VND',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    }, randomUUID());
    return result ? store.finishSession(session.checkoutToken, result) : session;
  }

  function refund({ paymentId, bookingId }, { key = 'refund:01', reason = 'Khách hủy vé' } = {}) {
    return client.post(`/api/internal/payments/${paymentId}/refunds`)
      .set('X-Service-Api-Key', config.PAYMENT_API_KEY).set('Authorization', authorization)
      .set('Idempotency-Key', key).send({ bookingId, reason });
  }

  const readPayment = ({ paymentId }) => db('payment_sessions').where({ id: paymentId }).first();

  it('hoàn một lần, gọi lặp với cùng hoặc khác khóa trả cùng kết quả', async () => {
    const payment = await createPayment('succeeded');
    const first = await refund(payment).expect(200);
    expect(first.body).toEqual({
      data: {
        paymentId: payment.paymentId,
        bookingId: payment.bookingId,
        status: 'refunded',
        refundedAt: expect.any(String),
      },
    });
    const sameKey = await refund(payment).expect(200);
    const otherKey = await refund(payment, { key: 'refund:02', reason: 'Lý do khác' }).expect(200);
    expect(sameKey.body).toEqual(first.body);
    expect(otherKey.body).toEqual(first.body);

    const row = await readPayment(payment);
    expect(row).toMatchObject({ status: 'succeeded', refund_reason: 'Khách hủy vé' });
    expect(row.refunded_at.toISOString()).toBe(first.body.data.refundedAt);
    const events = await db('payment_events').where({ payment_id: payment.paymentId });
    expect(events.map(({ payload }) => payload.type)).toEqual(['payment.succeeded']);
  });

  it('các yêu cầu đồng thời nhận cùng một kết quả', async () => {
    const payment = await createPayment('succeeded');
    const responses = await Promise.all(Array.from({ length: 5 }, (_, index) => (
      refund(payment, { key: `refund:${index}`, reason: `Lý do ${index}` })
    )));
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(responses.map(({ text }) => text)).size).toBe(1);
  });

  it('trả cùng lỗi 404 khi sai bookingId hoặc không có thanh toán', async () => {
    const payment = await createPayment('succeeded');
    const mismatch = await refund({ ...payment, bookingId: randomUUID() }).expect(404);
    const unknown = await refund({ ...payment, paymentId: randomUUID() }).expect(404);
    expect(mismatch.body.error.code).toBe('NOT_FOUND');
    expect(unknown.body).toEqual(mismatch.body);
    expect((await readPayment(payment)).refunded_at).toBeNull();
  });

  it.each(['pending', 'failed', 'expired'])('không hoàn thanh toán ở trạng thái %s', async (status) => {
    const payment = await createPayment(status === 'failed' ? 'failed' : undefined);
    if (status === 'expired') {
      await db('payment_sessions').where({ id: payment.paymentId })
        .update({ expires_at: db.raw("clock_timestamp() - interval '1 second'") });
      await store.getSession(payment.checkoutToken);
    }
    const response = await refund(payment).expect(409);
    expect(response.body.error.code).toBe('PAYMENT_NOT_REFUNDABLE');
    expect(await readPayment(payment)).toMatchObject({ status, refunded_at: null, refund_reason: null });
  });

  it('CSDL chặn dữ liệu hoàn tiền thiếu hoặc sai trạng thái', async () => {
    const pending = await createPayment();
    const succeeded = await createPayment('succeeded');
    const update = ({ paymentId }, values) => db('payment_sessions').where({ id: paymentId }).update(values);
    const violation = { code: '23514', constraint: 'payment_sessions_refund_check' };
    await expect(update(pending, { refunded_at: new Date(), refund_reason: 'Sai' }))
      .rejects.toMatchObject(violation);
    await expect(update(succeeded, { refunded_at: new Date() })).rejects.toMatchObject(violation);
    await expect(update(succeeded, { refund_reason: 'Thiếu' })).rejects.toMatchObject(violation);
  });

  it('migration hoàn tiền chạy xuôi và ngược, giữ phiên và ràng buộc cũ', async () => {
    const payment = await createPayment('succeeded');
    const rollback = new Error('rollback');
    await expect(db.transaction(async (trx) => {
      const readChecks = async () => (await trx('pg_constraint').select('conname')
        .where({ contype: 'c' }).whereRaw('conrelid = ?::regclass', [`${schema}.payment_sessions`])
        .orderBy('conname')).map(({ conname }) => conname);
      const before = await readChecks();
      expect(before).toContain('payment_sessions_refund_check');

      await refundMigration.down(trx);
      expect(await trx.schema.hasColumn('payment_sessions', 'refunded_at')).toBe(false);
      expect(await trx.schema.hasColumn('payment_sessions', 'refund_reason')).toBe(false);
      expect(await readChecks()).toEqual(before.filter((name) => name !== 'payment_sessions_refund_check'));

      await refundMigration.up(trx);
      expect(await readChecks()).toEqual(before);
      expect(await trx('payment_sessions').where({ id: payment.paymentId }).first())
        .toMatchObject({ status: 'succeeded', refunded_at: null, refund_reason: null });
      throw rollback;
    })).rejects.toBe(rollback);
  });
});
