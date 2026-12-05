import { fileURLToPath } from 'node:url';

function parseConnection(value, variable) {
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
      throw new Error();
    }
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!database || database.includes('/')) throw new Error();
    return { url, database };
  } catch {
    // Không đưa connection string có mật khẩu vào thông báo lỗi.
    throw new Error(`${variable} phải là PostgreSQL URL có host và tên CSDL rõ ràng`);
  }
}

export function getDatabaseConfig(environment, env = process.env) {
  if (!['development', 'test', 'production'].includes(environment)) {
    throw new Error('Môi trường CSDL không được hỗ trợ');
  }

  const variable = environment === 'test' ? 'DATABASE_URL_TEST' : 'DATABASE_URL';
  const connectionString = env[variable]?.trim();
  if (!connectionString) throw new Error(`Thiếu ${variable}`);
  const { url, database } = parseConnection(connectionString, variable);

  if (environment === 'test') {
    if (database !== 'cinema_test' || url.search || url.hash) {
      throw new Error('DATABASE_URL_TEST phải trỏ cinema_test, không có query hoặc fragment');
    }
    if (env.DATABASE_URL) {
      const development = parseConnection(env.DATABASE_URL, 'DATABASE_URL');
      if (
        development.database === database &&
        development.url.hostname === url.hostname &&
        (development.url.port || '5432') === (url.port || '5432')
      ) {
        throw new Error('CSDL test phải khác CSDL development');
      }
    }
  }

  return {
    client: 'pg',
    connection: { connectionString, connectionTimeoutMillis: 5000 },
    acquireConnectionTimeout: 10000,
    pool: {
      min: 2,
      max: 10,
      afterCreate(connection, done) {
        connection.query('SET statement_timeout = 5000', (error) => done(error, connection));
      },
    },
    migrations: {
      directory: fileURLToPath(new URL('../migrations/', import.meta.url)),
      loadExtensions: ['.js'],
    },
    seeds: { directory: fileURLToPath(new URL('../seeds/', import.meta.url)) },
  };
}
