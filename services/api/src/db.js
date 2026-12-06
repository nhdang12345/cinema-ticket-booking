import knex from 'knex';
import knexConfig from '../knexfile.js';

/** Tạo kết nối Knex (có connection pool) theo môi trường. Dùng chung cho cả service lõi. */
export function createDb(env = process.env.NODE_ENV ?? 'development', connectionUrl) {
  const cfg = knexConfig[env] ?? knexConfig.development;
  return knex(connectionUrl ? { ...cfg, connection: connectionUrl } : cfg);
}