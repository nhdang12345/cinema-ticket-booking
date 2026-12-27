import { Router } from 'express';
import { authorize, scopeToCinema } from '../../middlewares/auth.js';
import { noStore } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { createBookingManageService } from './manage-service.js';
import * as s from './schemas.js';

const passThrough = (req, res, next) => next();

export function createBookingManageRouter({
  db, authenticate, lookupLimiter = passThrough, checkInLimiter = passThrough, now,
}) {
  const router = Router();
  const service = createBookingManageService(db, { now });
  const byId = { params: s.idParams, query: s.emptyQuery };
  const guest = [noStore, lookupLimiter, validate({ query: s.emptyQuery, body: s.guestCredentials })];
  const customer = [noStore, authenticate, authorize('customer')];
  // server.js đã chạy authenticate cho /admin.
  const managers = [noStore, authorize('manager', 'admin'), scopeToCinema];
  const checkers = [noStore, authorize('staff', 'manager', 'admin'), scopeToCinema];

  router.post('/bookings/lookup', guest, async (req, res) => {
    res.json({ data: await service.lookup(req.valid.body) });
  });
  router.post('/bookings/cancel', guest, async (req, res) => {
    res.json({ data: await service.cancelAsGuest(req.valid.body) });
  });

  router.get('/me/bookings', customer, validate({ query: s.myBookingsQuery }), async (req, res) => {
    res.json(await service.listMyBookings(req.valid.query, req.auth.userId));
  });
  router.get('/me/bookings/:id', customer, validate(byId), async (req, res) => {
    res.json({ data: await service.getMyBooking(req.valid.params.id, req.auth.userId) });
  });
  router.post('/me/bookings/:id/cancel', customer, validate({ ...byId, body: s.emptyBody }), async (req, res) => {
    res.json({ data: await service.cancelAsOwner(req.valid.params.id, req.auth.userId) });
  });

  router.get('/admin/bookings', managers, validate({ query: s.adminBookingsQuery }), async (req, res) => {
    res.json(await service.listAdminBookings(req.valid.query, req.cinemaScope));
  });
  router.get('/admin/check-in/showtimes', checkers, validate({ query: s.emptyQuery }), async (req, res) => {
    res.json({ data: await service.listCheckInShowtimes(req.cinemaScope) });
  });
  router.get('/admin/showtimes/:id/attendees', checkers,
    validate({ params: s.idParams, query: s.attendeesQuery }), async (req, res) => {
      res.json(await service.listAttendees(req.valid.params.id, req.valid.query, req.cinemaScope));
    });
  router.post('/admin/showtimes/:id/check-ins', checkers, checkInLimiter,
    validate({ ...byId, body: s.checkInBody }), async (req, res) => {
      res.json({ data: await service.checkIn({
        showtimeId: req.valid.params.id, qrToken: req.valid.body.qrToken,
        cinemaId: req.cinemaScope, userId: req.auth.userId,
      }) });
    });
  return router;
}
