import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { Router } from 'express';
import { noStore } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../utils/errors.js';
import { paymentEvent } from './schemas.js';

export const webhookPath = '/payments/webhook';
export const timestampHeader = 'X-Webhook-Timestamp';
export const signatureHeader = 'X-Webhook-Signature';

const toleranceSeconds = 300;

function verifySignature(secret) {
  return (req, res, next) => {
    if (!secret) {
      return res.status(503).json({
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Webhook thanh toán chưa được cấu hình' },
      });
    }

    const timestamp = req.get(timestampHeader) ?? '';
    const signature = req.get(signatureHeader) ?? '';
    // Request không có body không đi qua parser.
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
    const valid = /^\d{1,12}$/.test(timestamp)
      && Math.abs(Date.now() / 1000 - Number(timestamp)) <= toleranceSeconds
      && /^[0-9a-f]{64}$/i.test(signature)
      && timingSafeEqual(expected, Buffer.from(signature, 'hex'));
    if (!valid) {
      return next(new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Chữ ký hoặc thời điểm webhook không hợp lệ'));
    }

    try {
      req.body = JSON.parse(body.toString('utf8'));
    } catch {
      return next(new AppError(400, 'INVALID_JSON', 'JSON không hợp lệ'));
    }
    return next();
  };
}

/** Phải gắn trước express.json để chữ ký được kiểm tra trên đúng bytes đã nhận. */
export function createPaymentWebhookRouter({ service, secret }) {
  const router = Router();
  router.post(
    webhookPath,
    noStore,
    express.raw({ type: () => true, limit: '10kb' }),
    verifySignature(secret),
    validate({ body: paymentEvent }),
    async (req, res) => {
      await service.record(req.valid.body);
      res.status(204).end();
    },
  );
  return router;
}
