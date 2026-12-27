import { loadConfig } from './config.js';
import { createApp, logger } from './app.js';
import { openDatabase } from './db.js';
import { createEmailSender } from './email.js';
import { apiBasePath } from './openapi.js';
import { createEmailQueue, startEmailWorker } from './queue.js';
import { createNotificationRouter } from './router.js';

const config = loadConfig();
if (!config.SERVICE_AUTH_PUBLIC_KEY) {
  logger.warn('Thiếu SERVICE_AUTH_PUBLIC_KEY, API nội bộ sẽ từ chối mọi yêu cầu');
}
const db = await openDatabase(config.DATABASE_URL);
const queue = createEmailQueue(db, createEmailSender(config));
const app = createApp({
  serviceName: 'notification',
  readinessCheck: () => db.raw('select 1'),
  routes: [[apiBasePath, createNotificationRouter({
    apiKey: config.NOTIFICATION_API_KEY,
    publicKey: config.SERVICE_AUTH_PUBLIC_KEY,
    queue,
  })]],
});
const stopWorker = startEmailWorker(queue, logger);

const server = app.listen(config.PORT, () => {
  logger.info(`notification đang chạy tại cổng ${config.PORT}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Nhận ${signal}, đang tắt service...`);
  const workerStopped = stopWorker();
  server.close(async () => {
    await workerStopped;
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 30_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
