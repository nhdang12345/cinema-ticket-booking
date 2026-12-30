import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openPaymentDatabase } from '../src/db.js';
import { createPaymentStore } from '../src/payment-store.js';
import { createWebhookQueue, createWebhookSender, signWebhook, startWebhookWorker } from '../src/webhook.js';

const secret = 'webhook-example-secret';

describe('D4 webhook sender', () => {
  let server;
  let received;
  let reply;

  beforeEach(async () => {
    received = [];
    reply = { status: 204 };
    server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      received.push({ headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(reply.status, reply.headers).end();
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
  });

  afterEach(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  const sender = () => createWebhookSender({ url: `http://127.0.0.1:${server.address().port}/`, secret });

  it('matches the signature vector shared with Core', () => {
    expect(signWebhook('webhook-example-secret', '1767225600', '{"eventId":"demo"}'))
      .toBe('5372e1ce4a9ff51f2ca4d6e04cbbdbf25cdf419cbd32e510bbb099b55503bfee');
  });

  it('signs the exact bytes sent with the current time', async () => {
    const payload = { eventId: randomUUID(), type: 'payment.succeeded' };
    await expect(sender()(payload)).resolves.toBe(204);

    const [{ headers, body }] = received;
    expect(JSON.parse(body)).toEqual(payload);
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-request-id']).toBe(payload.eventId);
    expect(Math.abs(Date.now() / 1000 - Number(headers['x-webhook-timestamp']))).toBeLessThan(5);
    expect(headers['x-webhook-signature']).toBe(signWebhook(secret, headers['x-webhook-timestamp'], body));
  });

  it('does not follow redirects', async () => {
    reply = { status: 307, headers: { Location: '/elsewhere' } };
    await expect(sender()({ eventId: randomUUID() })).rejects.toThrow();
    expect(received).toHaveLength(1);
  });
});

describe('D4 webhook worker', () => {
  it('keeps polling after a queue error and waits for the active delivery on stop', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    let finish;
    const deliverNext = vi.fn()
      .mockRejectedValueOnce(new Error('database down'))
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const stop = startWebhookWorker({ deliverNext }, logger);
    await vi.waitFor(() => expect(deliverNext).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(logger.error).toHaveBeenCalledOnce();

    let stopped = false;
    const stopping = stop().then(() => { stopped = true; });
    await Promise.resolve();
    expect(stopped).toBe(false);
    finish({ eventId: 'demo', attempts: 1, status: 500, delivered: false });
    await stopping;
    expect(logger.warn).toHaveBeenCalledOnce();
    expect(deliverNext).toHaveBeenCalledTimes(2);
  });
});

const databaseUrl = process.env.DATABASE_URL_TEST;
const schema = `payment_test_${randomUUID().replaceAll('-', '')}`;

describe.skipIf(!databaseUrl)('D4 webhook delivery with PostgreSQL', () => {
  let db;
  let store;
  const send = vi.fn();

  beforeAll(async () => {
    if (new URL(databaseUrl).pathname !== '/cinema_test') {
      throw new Error('DATABASE_URL_TEST must point to cinema_test');
    }
    db = await openPaymentDatabase(databaseUrl, schema);
    store = createPaymentStore(db);
  });

  beforeEach(async () => {
    send.mockReset();
    await db('payment_events').del();
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.raw('drop schema ?? cascade', [schema]);
    } finally {
      await db.destroy();
    }
  });

  async function finishedPayment() {
    const session = await store.createSession({
      bookingId: randomUUID(),
      amount: 120000,
      currency: 'VND',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    }, randomUUID());
    await store.finishSession(session.checkoutToken, 'succeeded');
    return db('payment_events').where({ payment_id: session.paymentId }).first();
  }

  const makeDue = () => db('payment_events').update({ next_attempt_at: db.raw('clock_timestamp()') });
  const secondsToRetry = async () => {
    const { rows: [{ seconds }] } = await db.raw(
      'select extract(epoch from next_attempt_at - clock_timestamp())::float as seconds from payment_events',
    );
    return seconds;
  };

  it('retries the same event after Core errors and marks it delivered only on 204', async () => {
    const event = await finishedPayment();
    const queue = createWebhookQueue(db, send);
    send.mockResolvedValueOnce(500).mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(200).mockResolvedValueOnce(204);

    const statuses = [500, null, 200, 204];
    for (const [index, status] of statuses.entries()) {
      const delivered = status === 204;
      await expect(queue.deliverNext()).resolves.toEqual({
        eventId: event.id, attempts: index + 1, status, delivered,
      });
      const row = await db('payment_events').where({ id: event.id }).first();
      expect(row.delivered_at !== null).toBe(delivered);
      await expect(queue.deliverNext()).resolves.toBeNull();
      if (!delivered) {
        const expected = 15 * 2 ** index;
        const wait = await secondsToRetry();
        expect(wait).toBeGreaterThan(expected - 5);
        expect(wait).toBeLessThanOrEqual(expected);
      }
      await makeDue();
    }

    await expect(queue.deliverNext()).resolves.toBeNull();
    expect(send).toHaveBeenCalledTimes(4);
    for (const [payload] of send.mock.calls) expect(payload).toEqual(event.payload);
  });

  it('caps the retry delay and never gives up on an event', async () => {
    await finishedPayment();
    await db('payment_events').update({ attempts: 5000 });
    send.mockResolvedValue(503);
    await expect(createWebhookQueue(db, send).deliverNext()).resolves.toMatchObject({ attempts: 5001 });
    const wait = await secondsToRetry();
    expect(wait).toBeGreaterThan(955);
    expect(wait).toBeLessThanOrEqual(960);
  });

  it('lets only one of two concurrent workers send an event', async () => {
    await finishedPayment();
    send.mockResolvedValue(204);
    const results = await Promise.all([
      createWebhookQueue(db, send).deliverNext(),
      createWebhookQueue(db, send).deliverNext(),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it('rolls the delivery migration back and forward without losing events', async () => {
    const event = await finishedPayment();
    const directory = new URL('../migrations/', import.meta.url);
    const { up, down } = await import(new URL('202612260001_add_event_delivery.js', directory));
    await down(db);
    expect(await db.schema.hasColumn('payment_events', 'delivered_at')).toBe(false);
    await up(db);
    send.mockResolvedValue(204);
    await expect(createWebhookQueue(db, send).deliverNext())
      .resolves.toMatchObject({ eventId: event.id, attempts: 1, delivered: true });
  });
});
