import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { emailRequest, idempotencyKey } from './email-schema.js';
import { apiKeyHeader, buildNotificationOpenApi, emailPath, idempotencyHeader } from './openapi.js';

const digest = (key) => createHash('sha256').update(key).digest();

export function createNotificationRouter({ apiKey, queue }) {
  const router = Router();
  const keyDigest = digest(apiKey);
  const openapi = buildNotificationOpenApi();

  router.get('/openapi.json', (req, res) => res.json(openapi));
  router.post(emailPath, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const suppliedKey = req.get(apiKeyHeader);
    if (!suppliedKey || !timingSafeEqual(keyDigest, digest(suppliedKey))) {
      return res.status(401).json({ error: {
        code: 'UNAUTHORIZED', message: 'API key không hợp lệ',
      } });
    }

    const key = idempotencyKey.safeParse(req.get(idempotencyHeader));
    const payload = emailRequest.safeParse(req.body);
    if (!key.success || !payload.success) {
      return res.status(400).json({ error: {
        code: 'VALIDATION_ERROR', message: 'Dữ liệu email hoặc Idempotency-Key không hợp lệ',
      } });
    }

    const data = await queue.enqueue(key.data, payload.data);
    if (!data) {
      return res.status(409).json({ error: {
        code: 'IDEMPOTENCY_CONFLICT', message: 'Khóa gửi email đã dùng cho nội dung khác',
      } });
    }

    return res.status(202).json({ data });
  });
  return router;
}
