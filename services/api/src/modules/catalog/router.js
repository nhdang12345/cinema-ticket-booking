import { Router } from 'express';
import * as s from './schemas.js';
import { apiError, invalidInput } from './errors.js';
import { createCatalogService } from './service.js';
import { createCatalogController } from './controller.js';

// TV1 cung cấp req.auth đã xác minh trước router; header/body không được dùng để giả lập role.
function requireAdmin(req, res, next) {
  if (!req.auth?.userId || !req.auth?.role) return next(apiError(401, 'UNAUTHORIZED', 'Cần đăng nhập'));
  if (req.auth.role !== 'admin') return next(apiError(403, 'FORBIDDEN', 'Không có quyền truy cập'));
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

export function createCatalogRouter({ db, now }) {
  const router = Router();
  const c = createCatalogController(createCatalogService(db, { now }));
  const params = s.idParams;
  const query = s.emptyQuery;

  router.get('/genres', validate({ query: s.genreQuery }), c.listGenres);
  router.get('/movies', validate({ query: s.publicMovieQuery }), c.listMovies(false));
  router.get('/movies/:id', validate({ params, query }), c.getMovie(false));
  router.get('/combos', validate({ query: s.publicComboQuery }), c.listCombos(false));
  router.get('/admin/genres', requireAdmin, validate({ query: s.genreQuery }), c.listGenres);
  router.post('/admin/genres', requireAdmin, validate({ query, body: s.genreCreate }), c.createGenre);
  router.get('/admin/genres/:id', requireAdmin, validate({ params, query }), c.getGenre);
  router.patch('/admin/genres/:id', requireAdmin, validate({ params, query, body: s.genrePatch }), c.updateGenre);
  router.delete('/admin/genres/:id', requireAdmin, validate({ params, query }), c.deleteGenre);
  router.get('/admin/movies', requireAdmin, validate({ query: s.adminMovieQuery }), c.listMovies(true));
  router.post('/admin/movies', requireAdmin, validate({ query, body: s.movieCreate }), c.createMovie);
  router.get('/admin/movies/:id', requireAdmin, validate({ params, query }), c.getMovie(true));
  router.patch('/admin/movies/:id', requireAdmin, validate({ params, query, body: s.moviePatch }), c.updateMovie);
  router.delete('/admin/movies/:id', requireAdmin, validate({ params, query }), c.deleteMovie);
  router.get('/admin/price-rules', requireAdmin, validate({ query: s.priceRuleQuery }), c.listPriceRules);
  router.post('/admin/price-rules', requireAdmin, validate({ query, body: s.priceRuleCreate }), c.createPriceRule);
  router.get('/admin/price-rules/:id', requireAdmin, validate({ params, query }), c.getPriceRule);
  router.patch('/admin/price-rules/:id', requireAdmin, validate({ params, query, body: s.priceRulePatch }), c.updatePriceRule);
  router.delete('/admin/price-rules/:id', requireAdmin, validate({ params, query }), c.deletePriceRule);
  router.get('/admin/combos', requireAdmin, validate({ query: s.adminComboQuery }), c.listCombos(true));
  router.post('/admin/combos', requireAdmin, validate({ query, body: s.comboCreate }), c.createCombo);
  router.get('/admin/combos/:id', requireAdmin, validate({ params, query }), c.getCombo);
  router.patch('/admin/combos/:id', requireAdmin, validate({ params, query, body: s.comboPatch }), c.updateCombo);
  router.delete('/admin/combos/:id', requireAdmin, validate({ params, query }), c.deleteCombo);
  return router;
}
