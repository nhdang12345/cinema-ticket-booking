import { randomUUID } from 'node:crypto';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: ['req.headers["x-service-api-key"]', 'req.headers.authorization', 'req.headers["idempotency-key"]'],
});

/**
 * @param {object} options
 * @param {string} options.serviceName
 * @param {() => Promise<unknown>} [options.readinessCheck] ví dụ () => db.raw('select 1')
 * @param {Array<[string, import('express').Router]>} [options.routes] các router nghiệp vụ
 */
export function createApp({ serviceName = 'api', readinessCheck, routes = [] } = {}) {
  const app = express();

  app.disable('x-powered-by');
  // Chạy sau proxy (Render, Vercel): lấy đúng IP người dùng cho rate limit và log
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(compression());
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
  app.use(express.json({ limit: '100kb' }));

  // Liveness: process còn sống
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: serviceName });
  });

  // Readiness: các phụ thuộc (CSDL...) đã sẵn sàng
  app.get('/health/ready', async (req, res) => {
    try {
      if (readinessCheck) await readinessCheck();
      res.json({ status: 'ready', service: serviceName });
    } catch {
      req.log.warn('Readiness check failed');
      res.status(503).json({ status: 'unavailable', service: serviceName });
    }
  });

  for (const [path, router] of routes) {
    app.use(path, router);
  }

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' } });
  });

  // Xử lý lỗi chung: không lộ stack trace ra client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) req.log?.error({ status }, 'Unhandled error');
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'JSON không hợp lệ' } });
    }
    const isClientError = status < 500;
    res.status(status).json({
      error: {
        code: isClientError
          ? (err.code ?? (status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST'))
          : 'INTERNAL_ERROR',
        message: isClientError ? err.message : 'Đã có lỗi xảy ra',
      },
    });
  });

  return app;
}
