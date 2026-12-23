import { loadEnv } from './config/env.js';
import { createApp, logger } from './app.js';
import { createDb } from './db.js';
import { createAuthenticate } from './middlewares/auth.js';
import { createRateLimiters } from './middlewares/security.js';
import { createAuthRouters } from './modules/auth/auth.routes.js';
import { createCinemaRouter } from './modules/cinemas/router.js';
import { createCatalogRouter } from './modules/catalog/router.js';
import { createShowtimeRouter } from './modules/showtimes/router.js';
import { createShowtimeService } from './modules/showtimes/service.js';
import { startShowtimeJob } from './modules/showtimes/job.js';

const config = loadEnv();
const db = createDb(config.NODE_ENV, config.DATABASE_URL);
const { loginLimiter } = createRateLimiters(config);
const { authRouter, adminRouter } = createAuthRouters({ db, config, loginLimiter });

const app = createApp({
  serviceName: 'api',
  readinessCheck: () => db.raw('select 1'),
  config,
  routes: [
    ['/api/auth', authRouter],
    ['/api/admin', createAuthenticate(config)],
    ['/api/admin', adminRouter],
    ['/api', createCinemaRouter({ db })],
    ['/api', createCatalogRouter({ db })],
    ['/api', createShowtimeRouter({ db })],
  ],
});

const showtimeJob = startShowtimeJob({ service: createShowtimeService(db), logger });

const server = app.listen(config.PORT, () => {
  logger.info(`api đang chạy tại cổng ${config.PORT}`);
});

// Tắt êm: ngừng nhận request mới, xử lý nốt request đang chạy rồi đóng CSDL
let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`Nhận ${signal}, đang tắt service...`);
  const jobStopped = showtimeJob.stop();
  server.close(async () => {
    await jobStopped;
    await db.destroy();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
