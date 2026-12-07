import { Router } from 'express';
import * as schemas from './schemas.js';
import { apiError, createCinemaService } from './service.js';
import { createCinemaController } from './controller.js';

// TV1 gắn middleware xác thực trước router này. Không đọc role từ header/body.
function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.auth?.userId || !req.auth?.role) {
      return next(apiError(401, 'UNAUTHORIZED', 'Cần đăng nhập'));
    }
    if (!roles.includes(req.auth.role) || (req.auth.role === 'manager' && !req.auth.cinemaId)) {
      return next(apiError(403, 'FORBIDDEN', 'Không có quyền truy cập'));
    }
    next();
  };
}

function validate(shape) {
  return (req, res, next) => {
    req.input = {};
    for (const [key, schema] of Object.entries(shape)) {
      const result = schema.safeParse(req[key]);
      if (!result.success) return next(apiError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ'));
      req.input[key] = result.data;
    }
    next();
  };
}

export function createCinemaRouter({ db }) {
  const router = Router();
  const c = createCinemaController(createCinemaService(db));
  const admin = requireRoles('admin');
  const reader = requireRoles('admin', 'manager');
  const params = schemas.idParams;
  const emptyQuery = schemas.publicCinemaQuery.pick({});

  router.get('/cinemas', validate({ query: schemas.publicCinemaQuery }), c.listCinemas(false));
  router.get('/cinemas/:id', validate({ params, query: emptyQuery }), c.getCinema(false));
  router.get('/admin/cinemas', admin, validate({ query: schemas.adminCinemaQuery }), c.listCinemas(true));
  router.post('/admin/cinemas', admin, validate({ query: emptyQuery, body: schemas.cinemaCreate }), c.createCinema);
  router.get('/admin/cinemas/:id', admin, validate({ params, query: emptyQuery }), c.getCinema(true));
  router.patch('/admin/cinemas/:id', admin, validate({ params, query: emptyQuery, body: schemas.cinemaPatch }), c.updateCinema);
  router.delete('/admin/cinemas/:id', admin, validate({ params, query: emptyQuery }), c.deleteCinema);
  router.get('/admin/rooms', reader, validate({ query: schemas.roomQuery }), c.listRooms);
  router.post('/admin/rooms', admin, validate({ query: emptyQuery, body: schemas.roomCreate }), c.createRoom);
  router.get('/admin/rooms/:id', reader, validate({ params, query: emptyQuery }), c.getRoom);
  router.patch('/admin/rooms/:id', admin, validate({ params, query: emptyQuery, body: schemas.roomPatch }), c.updateRoom);
  router.delete('/admin/rooms/:id', admin, validate({ params, query: emptyQuery }), c.deleteRoom);
  router.get('/admin/rooms/:id/seat-map', admin, validate({ params, query: emptyQuery }), c.getSeatMap);
  router.put('/admin/rooms/:id/seat-map', admin, validate({ params, query: emptyQuery, body: schemas.seatMapInput }), c.replaceSeatMap);
  return router;
}
