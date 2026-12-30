import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';
import { openPaymentDatabase } from './db.js';
import { createPaymentStore } from './payment-store.js';
import { apiBasePath, createPaymentRouter } from './router.js';
import { createWebhookQueue, createWebhookSender, startWebhookWorker } from './webhook.js';

const config = loadConfig();
if (!config.SERVICE_AUTH_PUBLIC_KEY) {
  logger.warn('Thiếu SERVICE_AUTH_PUBLIC_KEY, API nội bộ sẽ từ chối mọi yêu cầu');
}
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

const stopWebhooks = startWebhookWorker(createWebhookQueue(db, createWebhookSender({
  url: config.CORE_WEBHOOK_URL,
  secret: config.PAYMENT_WEBHOOK_SECRET,
})), logger);

const server = app.listen(config.PORT, () => {
  logger.info(`payment đang chạy tại cổng ${config.PORT}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(expiryTimer);
  logger.info(`Nhận ${signal}, đang tắt service...`);
  const webhooksStopped = stopWebhooks();
  server.close(async () => {
    await webhooksStopped;
    await expiryRun;
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
