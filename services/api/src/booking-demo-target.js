const RENDER_HOST = /^dpg-[a-z0-9-]+\.[a-z]+-postgres\.render\.com$/;

/** Cấu hình Knex để nạp dữ liệu demo vào PostgreSQL của Render từ máy cá nhân. Không đưa URL vào thông báo lỗi. */
export function renderDatabaseConfig(value, { skipCertCheck = false } = {}) {
  let url;
  try {
    url = new URL(value?.trim() ?? '');
  } catch {
    throw new Error('Thiếu RENDER_DATABASE_URL hoặc URL không hợp lệ');
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !RENDER_HOST.test(url.hostname) || !database) {
    throw new Error('Cần External Database URL của Render (host có đuôi -postgres.render.com)');
  }
  url.search = ''; // sslmode trong URL sẽ ghi đè cấu hình ssl bên dưới
  return {
    database,
    host: url.hostname,
    config: {
      client: 'pg',
      connection: {
        connectionString: url.href, connectionTimeoutMillis: 15_000, ssl: { rejectUnauthorized: !skipCertCheck },
      },
      acquireConnectionTimeout: 20_000,
      pool: {
        min: 0,
        max: 1,
        afterCreate(connection, done) {
          connection.query('SET statement_timeout = 60000', (error) => done(error, connection));
        },
      },
    },
  };
}
