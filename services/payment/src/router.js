import express, { Router } from 'express';
import helmet from 'helmet';
import { renderCheckout } from './checkout-page.js';
import {
  apiBasePath,
  buildPaymentOpenApi,
  checkoutPath,
  idempotencyHeader,
  paymentRefundsPath,
  paymentSessionsPath,
} from './openapi.js';
import {
  checkoutResult,
  checkoutToken,
  createPaymentRequest,
  idempotencyKey,
  paymentId,
  refundPaymentRequest,
} from './payment-schema.js';
import { createServiceAuth } from './service-auth.js';

export { apiBasePath };

const checkoutRoute = `${checkoutPath}/:checkoutToken`;
const formType = 'application/x-www-form-urlencoded';

function replyError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function missingSession(res) {
  return replyError(res, 404, 'NOT_FOUND', 'Không tìm thấy phiên thanh toán');
}

function sameOrigin(req, publicOrigin) {
  const origin = req.get('Origin');
  if (origin === publicOrigin) return true;
  // no-referrer may suppress Origin on same-origin browser form navigation.
  return (!origin || origin === 'null') && req.get('Sec-Fetch-Site') === 'same-origin';
}

export function createPaymentRouter({ store, config }) {
  const router = Router();
  const spec = buildPaymentOpenApi();
  const publicOrigin = new URL(config.PAYMENT_PUBLIC_URL).origin;
  const returnDestination = new URL(config.PAYMENT_RETURN_URL);
  const authenticate = createServiceAuth({
    apiKey: config.PAYMENT_API_KEY,
    publicKey: config.SERVICE_AUTH_PUBLIC_KEY,
    audience: 'cinema-payment',
  });

  function returnUrl({ bookingId }) {
    const url = new URL(returnDestination);
    url.searchParams.set('bookingId', bookingId);
    return url.href;
  }

  router.get('/openapi.json', (_req, res) => res.json(spec));
  router.post(paymentSessionsPath, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const scopes = await authenticate(req);
    if (!scopes) return replyError(res, 401, 'UNAUTHORIZED', 'Thông tin xác thực service không hợp lệ');
    if (!scopes.has('payments:create')) {
      return replyError(res, 403, 'FORBIDDEN', 'Token không có quyền tạo phiên thanh toán');
    }

    const key = idempotencyKey.safeParse(req.get(idempotencyHeader));
    const input = createPaymentRequest.safeParse(req.body);
    if (!key.success || !input.success) {
      return replyError(res, 400, 'VALIDATION_ERROR', 'Dữ liệu phiên thanh toán hoặc Idempotency-Key không hợp lệ');
    }

    const session = await store.createSession(input.data, key.data);
    const checkoutUrl = new URL(`${apiBasePath}${checkoutPath}/${session.checkoutToken}`, publicOrigin).href;
    return res.status(201).json({
      data: { paymentId: session.paymentId, checkoutUrl, expiresAt: session.expiresAt },
    });
  });

  router.post(paymentRefundsPath.replace('{paymentId}', ':paymentId'), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const scopes = await authenticate(req);
    if (!scopes) return replyError(res, 401, 'UNAUTHORIZED', 'Thông tin xác thực service không hợp lệ');
    if (!scopes.has('payments:refund')) {
      return replyError(res, 403, 'FORBIDDEN', 'Token không có quyền hoàn tiền');
    }

    const key = idempotencyKey.safeParse(req.get(idempotencyHeader));
    const input = refundPaymentRequest.safeParse(req.body);
    if (!key.success || !input.success) {
      return replyError(res, 400, 'VALIDATION_ERROR', 'Dữ liệu hoàn tiền hoặc Idempotency-Key không hợp lệ');
    }

    const id = paymentId.safeParse(req.params.paymentId);
    const refund = id.success ? await store.refundPayment(id.data, input.data) : null;
    if (!refund) return replyError(res, 404, 'NOT_FOUND', 'Không tìm thấy thanh toán');
    return res.json({ data: refund });
  });

  // Chromium also checks the redirect from a form against form-action.
  router.use(checkoutPath, helmet.contentSecurityPolicy({
    directives: { formAction: ["'self'", returnDestination.origin] },
  }), (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  });

  router.get(checkoutRoute, async (req, res) => {
    const token = checkoutToken.safeParse(req.params.checkoutToken);
    if (!token.success) return missingSession(res);
    const session = await store.getSession(token.data);
    if (!session) return missingSession(res);
    return res.type('html').send(renderCheckout(session, returnUrl(session)));
  });

  router.post(checkoutRoute, (req, res, next) => {
    if (!sameOrigin(req, publicOrigin)) {
      return replyError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin gửi biểu mẫu không được phép');
    }
    if (!req.is(formType)) {
      return replyError(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Biểu mẫu gửi sai Content-Type');
    }
    return next();
  }, express.urlencoded({ extended: false, limit: '1kb' }), async (req, res) => {
    const token = checkoutToken.safeParse(req.params.checkoutToken);
    if (!token.success) return missingSession(res);
    const payload = checkoutResult.safeParse(req.body);
    if (!payload.success) {
      return replyError(res, 400, 'VALIDATION_ERROR', 'Kết quả mô phỏng không hợp lệ');
    }
    const session = await store.finishSession(token.data, payload.data.result);
    if (!session) return missingSession(res);
    return res.redirect(303, returnUrl(session));
  });

  return router;
}
