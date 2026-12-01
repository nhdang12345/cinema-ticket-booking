import { randomUUID } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';

export const logger = pino({ level: process.env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createApp({ serviceName = 'api' } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = req.headers['x-request-id'] ?? randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: serviceName });
  });

  // TODO: gắn các router nghiệp vụ tại đây (auth, cinemas, movies, showtimes, bookings...)

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' } });
  });

  // Xử lý lỗi chung: không lộ stack trace ra client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    req.log?.error({ err }, 'Unhandled error');
    const status = err.status ?? 500;
    res.status(status).json({
      error: {
        code: err.code ?? 'INTERNAL_ERROR',
        message: status < 500 ? err.message : 'Đã có lỗi xảy ra',
      },
    });
  });

  return app;
}
