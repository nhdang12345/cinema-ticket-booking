// Cấu hình Knex. DATABASE_URL lấy từ biến môi trường.
const base = {
  client: 'pg',
  pool: { min: 2, max: 10 },
  migrations: { directory: './migrations' },
  seeds: { directory: './seeds' },
};

export default {
  development: { ...base, connection: process.env.DATABASE_URL },
  test: { ...base, connection: process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL },
  production: { ...base, connection: process.env.DATABASE_URL },
};
