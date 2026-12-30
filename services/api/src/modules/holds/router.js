import { Router } from 'express';
import { noStore } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { AppError } from '../../utils/errors.js';
import * as s from './schemas.js';
import { createHoldService } from './service.js';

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

function requireHoldToken(req, res, next) {
  const parsed = s.holdToken.safeParse(req.get('x-hold-token'));
  if (!parsed.success) return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu hoặc sai X-Hold-Token'));
  req.holdToken = parsed.data;
  next();
}

function customerOrGuest(req, res, next) {
  if (req.auth && req.auth.role !== 'customer') {
    return next(new AppError(403, 'FORBIDDEN', 'Chỉ khách hàng được giữ ghế'));
  }
  next();
}

const passThrough = (req, res, next) => next();

export function createHoldRouter({ db, authenticate, limiter = passThrough, ...options }) {
  const router = Router();
  const service = createHoldService(db, options);
  // Không có Authorization là khách vãng lai; có mà sai thì bị từ chối.
  const optionalAuth = (req, res, next) => (req.get('authorization') ? authenticate(req, res, next) : next());
  const base = { params: s.idParams, query: s.emptyQuery };

  router.get('/showtimes/:id/seat-availability', noStore, validate(base), async (req, res) => {
    res.json({ data: await service.getAvailability(req.valid.params.id) });
  });
  router.post('/showtimes/:id/holds', noStore, limiter, optionalAuth, customerOrGuest,
    validate({ ...base, body: s.holdCreate }), requireIdempotencyKey, async (req, res) => {
      const data = await service.createHold({
        showtimeId: req.valid.params.id, seatIds: req.valid.body.seatIds,
        idempotencyKey: req.idempotencyKey, userId: req.auth?.userId ?? null, ip: req.ip,
      });
      res.status(201).json({ data });
    });
  router.delete('/holds/:id', noStore, optionalAuth, validate(base), requireHoldToken, async (req, res) => {
    await service.releaseHold({
      holdId: req.valid.params.id, holdToken: req.holdToken, userId: req.auth?.userId ?? null,
    });
    res.status(204).end();
  });
  return router;
}
