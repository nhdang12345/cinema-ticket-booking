import { Router } from 'express';
import { apiError, invalidInput } from '../catalog/errors.js';
import * as s from './schemas.js';
import { createShowtimeService } from './service.js';
import { createShowtimeController } from './controller.js';

// TV1 gắn req.auth đã xác minh trước router; không lấy danh tính từ header/body tùy ý.
function requireOperator(req, res, next) {
  if (!req.auth?.userId || !req.auth?.role) return next(apiError(401, 'UNAUTHORIZED', 'Cần đăng nhập'));
  if (!['admin', 'manager'].includes(req.auth.role) || (req.auth.role === 'manager' && !req.auth.cinemaId)) {
    return next(apiError(403, 'FORBIDDEN', 'Không có quyền truy cập'));
  }
  next();
}

function validate(shape) {
  return (req, res, next) => {
    req.input = {};
    for (const [key, schema] of Object.entries(shape)) {
      const result = schema.safeParse(req[key]);
      if (!result.success) return next(invalidInput());
      req.input[key] = result.data;
    }
    next();
  };
}

export function createShowtimeRouter({ db, now }) {
  const router = Router();
  const c = createShowtimeController(createShowtimeService(db, { now }));
  const params = s.idParams;
  const query = s.emptyQuery;
  router.get('/showtimes', validate({ query: s.publicQuery }), c.listPublicShowtimes);
  router.get('/showtimes/:id', validate({ params, query }), c.getShowtime(false));
  router.get('/showtimes/:id/seat-map', validate({ params, query }), c.getSeatMap);
  router.get('/admin/showtimes', requireOperator, validate({ query: s.adminQuery }), c.listShowtimes);
  router.post('/admin/showtimes', requireOperator, validate({ query, body: s.showtimeCreate }), c.createShowtime);
  router.get('/admin/showtimes/:id', requireOperator, validate({ params, query }), c.getShowtime(true));
  router.patch('/admin/showtimes/:id', requireOperator, validate({ params, query, body: s.showtimePatch }), c.updateShowtime);
  router.delete('/admin/showtimes/:id', requireOperator, validate({ params, query }), c.deleteShowtime);
  router.patch('/admin/showtimes/:id/status', requireOperator, validate({ params, query, body: s.statusPatch }), c.changeStatus);
  return router;
}
