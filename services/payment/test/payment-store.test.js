import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openPaymentDatabase } from '../src/db.js';
import { createPaymentStore } from '../src/payment-store.js';

const databaseUrl = process.env.DATABASE_URL_TEST;
const schema = `payment_test_${randomUUID().replaceAll('-', '')}`;

function payment(overrides = {}) {
  return {
    bookingId: randomUUID(),
    amount: 120000,
    currency: 'VND',
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    ...overrides,
  };
}

describe.skipIf(!databaseUrl)('D3 payment sessions with PostgreSQL', () => {
  let db;
  let store;

  beforeAll(async () => {
    if (new URL(databaseUrl).pathname !== '/cinema_test') {
      throw new Error('DATABASE_URL_TEST must point to cinema_test');
    }
    db = await openPaymentDatabase(databaseUrl, schema);
    store = createPaymentStore(db);
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.raw('drop schema ?? cascade', [schema]);
    } finally {
      await db.destroy();
    }
  });

  it('persists a single session for concurrent identical requests and rejects conflicting requests', async () => {
    const input = payment();
    const key = 'duplicate';
    const [initial, replay] = await Promise.all([
      store.createSession(input, key),
      store.createSession(input, key),
    ]);
    expect(replay).toEqual(initial);
    expect(initial).toMatchObject({ ...input, status: 'pending' });
    expect(await store.createSession({
      ...input,
      bookingId: input.bookingId.toUpperCase(),
      expiresAt: input.expiresAt.replace('Z', '+00:00'),
    }, key)).toEqual(initial);
    expect(initial.checkoutToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await createPaymentStore(db).getSession(initial.checkoutToken)).toEqual(initial);
    expect(await db('payment_sessions').where({ booking_id: input.bookingId })).toHaveLength(1);
    await expect(store.createSession({ ...input, amount: 130000 }, key))
      .rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });
    await expect(store.createSession(input, 'different-key'))
      .rejects.toMatchObject({ status: 409, code: 'PAYMENT_ALREADY_EXISTS' });
  });

  it('keeps the first terminal result and creates one event even with concurrent submits', async () => {
    const input = payment();
    const session = await store.createSession(input, 'finish');
    const [first, second] = await Promise.all([
      store.finishSession(session.checkoutToken, 'succeeded'),
      store.finishSession(session.checkoutToken, 'failed'),
    ]);
    expect(['succeeded', 'failed']).toContain(first.status);
    expect(second).toEqual(first);
    const eventRows = await db('payment_events').where({ payment_id: session.paymentId });
    expect(eventRows).toHaveLength(1);
    expect(eventRows[0].payload).toMatchObject({
      eventId: eventRows[0].id,
      paymentId: session.paymentId,
      bookingId: session.bookingId,
      type: `payment.${first.status}`,
      amount: input.amount,
      currency: input.currency,
      occurredAt: expect.any(String),
    });
  });

  it('rejects new expired sessions and expires pending sessions exactly once', async () => {
    const past = payment({ expiresAt: '2000-01-01T00:00:00.000Z' });
    await expect(store.createSession(past, 'past')).rejects.toMatchObject({
      status: 409,
      code: 'PAYMENT_WINDOW_CLOSED',
    });
    expect(await db('payment_sessions').where({ booking_id: past.bookingId })).toHaveLength(0);

    const checkout = await store.createSession(payment(), 'expire-during-checkout');
    const sweeper = await store.createSession(payment(), 'expire-without-checkout');
    await db('payment_sessions').whereIn('id', [checkout.paymentId, sweeper.paymentId])
      .update({ expires_at: db.raw("clock_timestamp() - interval '1 second'") });
    const expired = await store.finishSession(checkout.checkoutToken, 'succeeded');
    expect(expired.status).toBe('expired');
    expect(await store.expirePending()).toBe(1);
    expect(await store.expirePending()).toBe(0);
    expect((await store.getSession(sweeper.checkoutToken)).status).toBe('expired');

    const events = await db('payment_events').whereIn('payment_id', [checkout.paymentId, sweeper.paymentId]);
    expect(events).toHaveLength(2);
    expect(events.map(({ payload }) => payload.type)).toEqual(['payment.expired', 'payment.expired']);
  });

  it('returns no session for an unknown checkout token', async () => {
    const missing = randomBytes(32).toString('base64url');
    await expect(store.getSession(missing)).resolves.toBeNull();
    await expect(store.finishSession(missing, 'succeeded')).resolves.toBeNull();
  });
});
