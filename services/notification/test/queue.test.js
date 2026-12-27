import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/db.js';
import { createEmailQueue } from '../src/queue.js';

const databaseUrl = process.env.DATABASE_URL_TEST;
const schema = `notification_test_${randomUUID().replaceAll('-', '')}`;
const payload = {
  template: 'verify_email',
  recipient: 'guest@example.test',
  data: { fullName: 'Lan', verificationUrl: 'https://example.test/verify?token=sample' },
};

describe.skipIf(!databaseUrl)('email queue with PostgreSQL', () => {
  let db;
  const send = vi.fn();

  beforeAll(async () => {
    if (new URL(databaseUrl).pathname !== '/cinema_test') {
      throw new Error('DATABASE_URL_TEST must point to cinema_test');
    }
    db = await openDatabase(databaseUrl, schema);
  });

  beforeEach(async () => {
    send.mockReset();
    await db('email_jobs').del();
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.raw('drop schema ?? cascade', [schema]);
    } finally {
      await db.destroy();
    }
  });

  it('stores one job for concurrent replays and rejects a changed payload', async () => {
    const queue = createEmailQueue(db, send);
    const [first, second] = await Promise.all([queue.enqueue('same', payload), queue.enqueue('same', payload)]);
    expect(first).toEqual(second);
    expect(await queue.enqueue('same', { ...payload, recipient: 'other@example.test' })).toBeNull();

    await Promise.all([queue.deliverNext(), queue.deliverNext()]);
    expect(send).toHaveBeenCalledExactlyOnceWith(payload, first.notificationId);
    expect(await db('email_jobs').first('status', 'payload')).toEqual({ status: 'sent', payload: null });
    expect(await queue.enqueue('same', payload)).toEqual({ ...first, status: 'sent' });
  });

  it('retries delivery, then drops the payload after the final failure', async () => {
    const queue = createEmailQueue(db, send.mockRejectedValue(Object.assign(new Error('SMTP unavailable'), { code: 'ECONNECTION' })));
    const { notificationId } = await queue.enqueue('retry', payload);

    for (const attempts of [1, 2, 3]) {
      await expect(queue.deliverNext()).resolves.toEqual({
        notificationId, attempts, status: attempts === 3 ? 'failed' : 'queued', reason: 'ECONNECTION',
      });
      await expect(queue.deliverNext()).resolves.toBeNull();
      await db('email_jobs').where({ id: notificationId }).update({ next_attempt_at: db.fn.now() });
    }

    expect(send).toHaveBeenCalledTimes(3);
    expect(await db('email_jobs').first('status', 'payload')).toEqual({ status: 'failed', payload: null });
  });
});
