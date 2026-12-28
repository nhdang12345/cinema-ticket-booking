import { randomUUID } from 'node:crypto';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { API_BASE_PATH } from './api-path.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { createCorsMiddleware, createRateLimiters } from './middlewares/security.js';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-hold-token"]',
      'req.headers["idempotency-key"]',
      'req.headers["x-webhook-signature"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.newPassword',
      '*.token',
      '*.refreshToken',
      '*.accessToken',
    ],
    censor: '[REDACTED]',
  },
});

/**
 * @param {object} options
 * @param {string} options.serviceName
 * @param {() => Promise<unknown>} [options.readinessCheck] ví dụ () => db.raw('select 1')
 * @param {Array<[string, import('express').Router]>} [options.routes] các router nghiệp vụ
 * @param {Array<[string, import('express').Router]>} [options.rawRoutes] các router tự đọc raw body, chạy trước parser JSON
 * @param {any} [options.config] cấu hình môi trường đã kiểm chứng
 */
export function createApp({ serviceName = 'api', readinessCheck, routes = [], rawRoutes = [], config } = {}) {
  const app = express();

  app.disable('x-powered-by');
  // Chạy sau proxy (Render, Vercel): lấy đúng IP người dùng cho rate limit và log
  app.set('trust proxy', config?.TRUST_PROXY ?? 1);

  app.use(helmet());
  if (config?.CORS_ORIGINS) {
    app.use(createCorsMiddleware(config.CORS_ORIGINS));
  }
  app.use(compression());
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = req.headers['x-request-id'] ?? randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url.startsWith('/health') },
    }),
  );
  // Liveness: process còn sống
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: serviceName });
  });

  // Readiness: các phụ thuộc (CSDL...) đã sẵn sàng
  app.get('/health/ready', async (req, res) => {
    try {
      if (readinessCheck) await readinessCheck();
      res.json({ status: 'ready', service: serviceName });
    } catch (err) {
      req.log.warn({ err }, 'Readiness check failed');
      res.status(503).json({ status: 'unavailable', service: serviceName });
    }
  });

  // Health check xử lý phía trên. Các request khác được giới hạn trước khi đọc JSON.
  if (config) {
    const { globalLimiter } = createRateLimiters(config);
    app.use(globalLimiter);
  }
  for (const [path, router] of rawRoutes) {
    app.use(path, router);
  }
  app.use(API_BASE_PATH + '/auth', express.json({ limit: '10kb' }));
  app.use(express.json({ limit: '100kb' }));

  for (const [path, router] of routes) {
    app.use(path, router);
  }

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' } });
  });

  app.use(errorHandler);

  return app;
}