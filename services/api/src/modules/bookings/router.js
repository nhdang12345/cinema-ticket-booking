import { Router } from 'express';
import { noStore } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../utils/errors.js';
import * as s from './schemas.js';
import { createBookingService } from './service.js';

function requireIdempotencyKey(req, res, next) {
  const parsed = s.idempotencyKey.safeParse(req.get('idempotency-key'));
  if (!parsed.success) {
    return next(new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [
      { location: 'headers', field: 'Idempotency-Key', message: 'Cần một UUID' },
    ]));
  }
  req.idempotencyKey = parsed.data;
  next();
}

function readHoldToken(req, res, next) {
  req.holdToken = s.holdToken.safeParse(req.get('x-hold-token')).data;
  next();
}

function requireHoldToken(req, res, next) {
  if (!req.holdToken) return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu hoặc sai X-Hold-Token'));
  next();
}

function requireCredential(req, res, next) {
  if (!req.auth && !req.holdToken) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Cần đăng nhập hoặc gửi X-Hold-Token'));
  }
  next();
}

function customerOrGuest(req, res, next) {
  if (req.auth && req.auth.role !== 'customer') {
    return next(new AppError(403, 'FORBIDDEN', 'Chỉ khách hàng được đặt vé'));
  }
  next();
}

const passThrough = (req, res, next) => next();

export function createBookingRouter({ db, authenticate, limiter = passThrough, paymentClient, now }) {
  const router = Router();
  const service = createBookingService(db, { paymentClient, now });
  // Không có Authorization là khách vãng lai; có mà sai thì bị từ chối.
  const optionalAuth = (req, res, next) => (req.get('authorization') ? authenticate(req, res, next) : next());
  const access = [optionalAuth, customerOrGuest, readHoldToken];

  router.post('/bookings', noStore, limiter, access, requireHoldToken,
    validate({ query: s.emptyQuery, body: s.bookingCreate }), requireIdempotencyKey, async (req, res) => {
      const data = await service.createBooking({
        body: req.valid.body, holdToken: req.holdToken,
        idempotencyKey: req.idempotencyKey, userId: req.auth?.userId ?? null,
      });
      res.status(201).json({ data });
    });
  router.post('/bookings/:id/payment-sessions', noStore, access, requireCredential,
    validate({ params: s.idParams, query: s.emptyQuery, body: s.emptyBody }), async (req, res) => {
      try {
        const data = await service.createPaymentSession(req.valid.params.id, {
          holdToken: req.holdToken, userId: req.auth?.userId ?? null,
        });
        res.status(201).json({ data });
      } catch (err) {
        if (err.code !== 'SERVICE_UNAVAILABLE') throw err;
        // errorHandler đổi mọi 5xx thành INTERNAL_ERROR nên trả thẳng ở đây.
        res.status(err.status).json({ error: { code: err.code, message: err.message } });
      }
    });
  return router;
}
