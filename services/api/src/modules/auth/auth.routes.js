import { Router } from 'express';
import { authorize, createAuthenticate } from '../../middlewares/auth.js';
import { noStore, requireAllowedOrigin } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { createAuthController } from './auth.controller.js';
import { createAuthRepository } from './auth.repository.js';
import { changePasswordSchema, lockUserParamsSchema, loginSchema, registerSchema } from './auth.schemas.js';
import { createAuthService } from './auth.service.js';

/**
 * Tạo router /api/auth.
 * @param {{ db: import('knex').Knex, config: any, loginLimiter?: import('express').RequestHandler }} deps
 */
export function createAuthRouter({ db, config, loginLimiter }) {
  const router = Router();
  const repo = createAuthRepository(db);
  const service = createAuthService({ db, repo, config });
  const controller = createAuthController(service, config);

  const authenticate = createAuthenticate(config);
  const checkOrigin = requireAllowedOrigin(config.CORS_ORIGINS);

  router.use(noStore);

  router.post('/register', validate({ body: registerSchema }), controller.register);

  if (loginLimiter) {
    router.post('/login', loginLimiter, validate({ body: loginSchema }), controller.login);
  } else {
    router.post('/login', validate({ body: loginSchema }), controller.login);
  }

  router.post('/refresh', checkOrigin, controller.refresh);
  router.post('/logout', checkOrigin, controller.logout);
  router.get('/me', authenticate, controller.me);

  router.post('/logout-all', checkOrigin, authenticate, controller.logoutAll);

  router.post(
    '/change-password',
    checkOrigin,
    authenticate,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );

  return router;
}

export function createAuthAdminRouter({ db, config }) {
  const router = Router();
  const repo = createAuthRepository(db);
  const service = createAuthService({ db, repo, config });
  const controller = createAuthController(service, config);
  const checkOrigin = requireAllowedOrigin(config.CORS_ORIGINS);

  router.patch(
    '/users/:userId/lock',
    noStore,
    checkOrigin,
    authorize('admin'),
    validate({ params: lockUserParamsSchema }),
    controller.lockUser,
  );

  return router;
}
