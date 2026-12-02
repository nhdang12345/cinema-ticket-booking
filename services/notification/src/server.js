import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';

const config = loadConfig();
const app = createApp({ serviceName: 'notification' });

const server = app.listen(config.PORT, () => {
  logger.info(`notification đang chạy tại cổng ${config.PORT}`);
});

function shutdown(signal) {
  logger.info(`Nhận ${signal}, đang tắt service...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));