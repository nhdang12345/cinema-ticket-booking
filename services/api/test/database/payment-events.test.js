import { randomUUID } from 'node:crypto';
import knex from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';
import { down, up } from '../../migrations/20261226000100_create_payment_webhook_events.js';
import { createPaymentEventService } from '../../src/modules/payments/service.js';

const schema = `tv3_d4_${randomUUID().replaceAll('-', '')}`;
let db;
let service;

beforeAll(async () => {
  const config = knexConfig.test;
  db = knex({ ...config, searchPath: [schema], pool: { ...config.pool, min: 0, max: 5 },
    migrations: { ...config.migrations, schemaName: schema } });
  const { rows } = await db.raw('SELECT current_database() AS name');
  expect(rows[0].name).toBe('cinema_test');
  await db.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  service = createPaymentEventService(db, { ticketSecret: 'd4-integration-test-secret-at-least-32-bytes' });
});

afterAll(async () => {
  if (!db) return;
  try {
    await db.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await db.destroy();
  }
});

const createEvent = () => ({
  eventId: randomUUID(),
  type: 'payment.succeeded',
  paymentId: randomUUID(),
  bookingId: randomUUID(),
  amount: 125000,
  currency: 'VND',
  occurredAt: '2026-12-26T03:00:00.000Z',
});
const stored = (eventId) => db('payment_webhook_events').where({ event_id: eventId });

describe('D4 payment events with PostgreSQL', () => {
  it('stores one row for concurrent and reordered replays', async () => {
    const event = createEvent();
    await Promise.all(Array.from({ length: 5 }, () => service.record(event)));
    await service.record(Object.fromEntries(Object.entries(event).reverse()));
    const rows = await stored(event.eventId);
    expect(rows).toHaveLength(1);
    expect(rows[0].payload).toEqual(event);
  });

  it('rejects the same event ID with other content and keeps the first payload', async () => {
    const event = createEvent();
    const results = await Promise.allSettled([
      service.record(event),
      service.record({ ...event, amount: 1 }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find(({ status }) => status === 'rejected').reason)
      .toMatchObject({ status: 409, code: 'IDEMPOTENCY_CONFLICT' });
    expect(await stored(event.eventId)).toHaveLength(1);
  });

  it('reverts its migration', async () => {
    await down(db);
    expect(await db.schema.hasTable('payment_webhook_events')).toBe(false);
    await up(db);
  });
});
