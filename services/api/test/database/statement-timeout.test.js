import knex from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexConfig from '../../knexfile.js';

let db;

beforeAll(async () => {
  const config = knexConfig.test;
  // One connection lets the recovery checks verify reuse of the same backend.
  db = knex({ ...config, pool: { ...config.pool, min: 0, max: 1 } });
  const { rows } = await db.raw('SELECT current_database() AS name');
  expect(rows[0].name).toBe('cinema_test');
});

afterAll(async () => {
  if (db) {
    await db.destroy();
  }
});

describe('PostgreSQL statement timeout', () => {
  it('applies the configured five-second timeout on a real connection', async () => {
    const { rows } = await db.raw('SHOW statement_timeout');
    expect(rows[0].statement_timeout).toBe('5s');
  });

  it('cancels a slow statement and recovers the same pooled connection after rollback', async () => {
    const before = (await db.raw('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const trx = await db.transaction();
    try {
      // Shorten only this transaction; production keeps the five-second default.
      await trx.raw("SET LOCAL statement_timeout = '50ms'");
      await expect(trx.raw('SELECT pg_sleep(1)')).rejects.toMatchObject({ code: '57014' });
      await expect(trx.raw('SELECT 1')).rejects.toMatchObject({ code: '25P02' });
    }
    finally {
      await trx.rollback();
    }
    const { rows } = await db.raw("SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS timeout");
    expect(rows[0]).toEqual({ pid: before, timeout: '5s' });
    expect((await db.raw('SELECT 1 AS ready')).rows[0].ready).toBe(1);
  });

  it('restores the default after committing a successful transaction with a local timeout', async () => {
    await db.transaction(async (trx) => {
      await trx.raw("SET LOCAL statement_timeout = '250ms'");
      const { rows } = await trx.raw('SHOW statement_timeout');
      expect(rows[0].statement_timeout).toBe('250ms');
      expect((await trx.raw('SELECT 1 AS ready')).rows[0].ready).toBe(1);
    });
    expect((await db.raw('SHOW statement_timeout')).rows[0].statement_timeout).toBe('5s');
  });
});
