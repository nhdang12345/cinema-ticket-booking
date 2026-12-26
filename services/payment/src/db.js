import { fileURLToPath } from 'node:url';
import knex from 'knex';

const directory = fileURLToPath(new URL('../migrations/', import.meta.url));

export async function openPaymentDatabase(connection, schema = 'payment') {
  const db = knex({
    client: 'pg',
    connection,
    searchPath: [schema],
    pool: { min: 0, max: 5 },
    acquireConnectionTimeout: 5000,
  });

  try {
    await db.raw('create schema if not exists ??', [schema]);
    await db.migrate.latest({ directory, schemaName: schema });
    return db;
  } catch (error) {
    await db.destroy();
    throw error;
  }
}
