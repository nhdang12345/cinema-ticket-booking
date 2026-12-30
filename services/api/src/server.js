import { loadEnv } from './config/env.js';
import { createApp, logger } from './app.js';
import { API_BASE_PATH } from './api-path.js';
import { createDb } from './db.js';
import { createAuthenticate } from './middlewares/auth.js';
import { createRateLimiters } from './middlewares/security.js';
import { createAuthRouters } from './modules/auth/auth.routes.js';
import { createCinemaRouter } from './modules/cinemas/router.js';
import { createCatalogRouter } from './modules/catalog/router.js';
import { createBookingRouter } from './modules/bookings/router.js';
import { createBookingManageRouter } from './modules/bookings/manage-router.js';
import { createServiceClients } from './modules/bookings/clients.js';
import { createBookingJobs, startBookingWorker } from './modules/bookings/jobs.js';
import { createHoldRouter } from './modules/holds/router.js';
import { createPaymentWebhookRouter } from './modules/payments/router.js';
import { createPaymentEventService } from './modules/payments/service.js';
import { createReportRouter } from './modules/reports/router.js';
import { createShowtimeRouter } from './modules/showtimes/router.js';
import { createShowtimeService } from './modules/showtimes/service.js';
import { startShowtimeJob } from './modules/showtimes/job.js';
import { createOpenApiRouter } from './openapi-router.js';

const config = loadEnv();
for (const name of ['SERVICE_AUTH_PRIVATE_KEY', 'PAYMENT_WEBHOOK_SECRET', 'PAYMENT_API_KEY']) {
  if (!config[name]) logger.warn(`Thiếu ${name}, luồng liên service tương ứng sẽ không hoạt động`);
}
const db = createDb(config.NODE_ENV, config.DATABASE_URL);
const { loginLimiter, resendLimiter, holdLimiter, lookupLimiter, checkInLimiter } = createRateLimiters(config);
const { authRouter, adminRouter } = createAuthRouters({ db, config, loginLimiter, resendLimiter, logger });

const authenticate = createAuthenticate(config);
const clients = createServiceClients({ config, logger });
const ticketSecret = config.JWT_ACCESS_SECRET;

const app = createApp({
  serviceName: 'api',
  readinessCheck: () => db.raw('select 1'),
  config,
  rawRoutes: [
    [API_BASE_PATH, createPaymentWebhookRouter({
      service: createPaymentEventService(db, { ticketSecret, logger }),
      secret: config.PAYMENT_WEBHOOK_SECRET,
    })],
  ],
  routes: [
    [`${API_BASE_PATH}/auth`, authRouter],
    [`${API_BASE_PATH}/admin`, authenticate],
    [`${API_BASE_PATH}/admin`, adminRouter],
    [API_BASE_PATH, createOpenApiRouter()],
    [API_BASE_PATH, createCinemaRouter({ db })],
    [API_BASE_PATH, createCatalogRouter({ db })],
    [API_BASE_PATH, createShowtimeRouter({ db })],
    [API_BASE_PATH, createHoldRouter({
      db, authenticate, limiter: holdLimiter, tokenSecret: config.JWT_ACCESS_SECRET,
      holdMinutes: config.SEAT_HOLD_MINUTES,
      maxActivePerUser: config.SEAT_HOLD_MAX_ACTIVE_PER_USER,
      maxActivePerIp: config.SEAT_HOLD_MAX_ACTIVE_PER_IP,
    })],
    [API_BASE_PATH, createBookingRouter({
      db, authenticate, limiter: holdLimiter, paymentClient: clients.payment,
    })],
    [API_BASE_PATH, createBookingManageRouter({ db, authenticate, lookupLimiter, checkInLimiter })],
    [API_BASE_PATH, createReportRouter({ db })],
  ],
});

const showtimeJob = startShowtimeJob({ service: createShowtimeService(db), logger });

const bookingWorker = startBookingWorker({
  jobs: createBookingJobs(db, { clients, ticketSecret }), logger,
});

const server = app.listen(config.PORT, () => {
  logger.info(`api đang chạy tại cổng ${config.PORT}`);
});

// Tắt êm: ngừng nhận request mới, xử lý nốt request đang chạy rồi đóng CSDL
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Nhận ${signal}, đang tắt service...`);
  const jobStopped = Promise.all([showtimeJob.stop(), bookingWorker.stop()]);
  server.close(async () => {
    await jobStopped;
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
