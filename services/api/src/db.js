import knex from 'knex';
import knexConfig from '../knexfile.js';

/** Tạo kết nối Knex (có connection pool) theo môi trường. Dùng chung cho cả service lõi. */
export function createDb(env = process.env.NODE_ENV ?? 'development') {
  if (!Object.hasOwn(knexConfig, env)) throw new Error('Môi trường CSDL không được hỗ trợ');
  return knex(knexConfig[env]);
}
