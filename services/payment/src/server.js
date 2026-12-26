import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';
import { openPaymentDatabase } from './db.js';
import { createPaymentStore } from './payment-store.js';
import { apiBasePath, createPaymentRouter } from './router.js';

const config = loadConfig();
const db = await openPaymentDatabase(config.DATABASE_URL);
const store = createPaymentStore(db);
const app = createApp({
  serviceName: 'payment',
  readinessCheck: () => db.raw('select 1'),
  routes: [[apiBasePath, createPaymentRouter({ config, store })]],
});

let expiryRun;
function expireSessions() {
  if (expiryRun) return;
  expiryRun = store.expirePending()
    .catch(() => logger.error('Không thể cập nhật phiên thanh toán hết hạn'))
    .finally(() => { expiryRun = undefined; });
}
const expiryTimer = setInterval(expireSessions, 30000);
expiryTimer.unref();
expireSessions();

const server = app.listen(config.PORT, () => {
  logger.info(`payment đang chạy tại cổng ${config.PORT}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(expiryTimer);
  logger.info(`Nhận ${signal}, đang tắt service...`);
  server.close(async () => {
    await expiryRun;
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
