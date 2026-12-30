import { Router } from 'express';
import { emailRequest, idempotencyKey } from './email-schema.js';
import { buildNotificationOpenApi, emailPath, idempotencyHeader } from './openapi.js';
import { createServiceAuth } from './service-auth.js';

const templateScopes = {
  verify_email: 'email:verification',
  password_reset: 'email:password-reset',
  ticket: 'email:ticket',
};

export function createNotificationRouter({ apiKey, publicKey, queue }) {
  const router = Router();
  const authenticate = createServiceAuth({ apiKey, publicKey, audience: 'cinema-notification' });
  const openapi = buildNotificationOpenApi();

  router.get('/openapi.json', (req, res) => res.json(openapi));
  router.post(emailPath, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const scopes = await authenticate(req);
    if (!scopes) {
      return res.status(401).json({ error: {
        code: 'UNAUTHORIZED', message: 'Thông tin xác thực service không hợp lệ',
      } });
    }

    const key = idempotencyKey.safeParse(req.get(idempotencyHeader));
    const payload = emailRequest.safeParse(req.body);
    if (!key.success || !payload.success) {
      return res.status(400).json({ error: {
        code: 'VALIDATION_ERROR', message: 'Dữ liệu email hoặc Idempotency-Key không hợp lệ',
      } });
    }

    if (!scopes.has(templateScopes[payload.data.template])) {
      return res.status(403).json({ error: {
        code: 'FORBIDDEN', message: 'Token không có quyền gửi mẫu email này',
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
