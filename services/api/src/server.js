import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';
import { createDb } from './db.js';
import { createCinemaRouter } from './modules/cinemas/router.js';
import { createCatalogRouter } from './modules/catalog/router.js';

const config = loadConfig();
const db = createDb(config.NODE_ENV);

const app = createApp({
  serviceName: 'api',
  readinessCheck: () => db.raw('select 1'),
  routes: [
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
