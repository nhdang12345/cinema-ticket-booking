import { Router } from 'express';
import { authorize, scopeToCinema } from '../../middlewares/auth.js';
import { noStore } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import * as s from './schemas.js';
import { createReportService } from './service.js';

/** server.js đã chạy authenticate cho /admin trước router này. */
export function createReportRouter({ db }) {
  const router = Router();
  const service = createReportService(db);
  const guards = [noStore, authorize('admin', 'manager'), scopeToCinema];

  const report = (name, query) => [guards, validate({ query }), async (req, res) => {
    res.json({ data: await service[name](req.valid.query, req.cinemaScope) });
  }];

  router.get('/admin/reports/summary', report('summary', s.reportQuery));
  router.get('/admin/reports/revenue-by-day', report('revenueByDay', s.reportQuery));
  router.get('/admin/reports/top-movies', report('topMovies', s.topMoviesQuery));
  router.get('/admin/reports/by-cinema', report('byCinema', s.byCinemaQuery));
  return router;
}
