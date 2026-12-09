import { loadEnv } from './config/env.js';
import { createApp, logger } from './app.js';
import { createDb } from './db.js';
import { createAuthenticate } from './middlewares/auth.js';
import { createRateLimiters } from './middlewares/security.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createCinemaRouter } from './modules/cinemas/router.js';
import { createCatalogRouter } from './modules/catalog/router.js';

const config = loadEnv();
const db = createDb(config.NODE_ENV, config.DATABASE_URL);
const { loginLimiter } = createRateLimiters(config);

const app = createApp({
  serviceName: 'api',
  readinessCheck: () => db.raw('select 1'),
  config,
  routes: [
    ['/api/auth', createAuthRouter({ db, config, loginLimiter })],
    ['/admin', createAuthenticate(config)],
    ['/', createCinemaRouter({ db })],
    ['/', createCatalogRouter({ db })],
  ],
});

const server = app.listen(config.PORT, () => {
  logger.info(`api đang chạy tại cổng ${config.PORT}`);
});

// Tắt êm: ngừng nhận request mới, xử lý nốt request đang chạy rồi đóng CSDL
function shutdown(signal) {
  logger.info(`Nhận ${signal}, đang tắt service...`);
  server.close(async () => {
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
