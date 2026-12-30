import { Router } from 'express';
import { authorize, createAuthenticate } from '../../middlewares/auth.js';
import { createPasswordResetLimiter, noStore, requireAllowedOrigin } from '../../middlewares/security.js';
import { validate } from '../../middlewares/validate.js';
import { createAuthController } from './auth.controller.js';
import { createAuthMailer } from './auth.mailer.js';
import { createAuthRepository } from './auth.repository.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  listUsersQuerySchema,
  lockUserParamsSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateUserAccessSchema,
  verifyEmailSchema,
} from './auth.schemas.js';
import { createAuthService } from './auth.service.js';

/**
 * Tạo router /api/auth và /api/admin dùng chung Auth service.
 * @param {{
 *   db: import('knex').Knex,
 *   config: any,
 *   loginLimiter?: import('express').RequestHandler,
 *   resendLimiter?: import('express').RequestHandler,
 *   mailer?: ReturnType<typeof createAuthMailer>,
 *   logger?: any,
 * }} deps
 */
export function createAuthRouters({ db, config, loginLimiter, resendLimiter, mailer, logger }) {
  const router = Router();
  const repo = createAuthRepository(db);
  const authMailer = mailer ?? createAuthMailer({ config, logger });
  const service = createAuthService({ db, repo, config, mailer: authMailer, logger });
  const controller = createAuthController(service, config);

  const authenticate = createAuthenticate(config);
  const checkOrigin = requireAllowedOrigin(config.CORS_ORIGINS);

  router.use(noStore);

  router.post('/register', validate({ body: registerSchema }), controller.register);
  router.post('/verify-email', validate({ body: verifyEmailSchema }), controller.verifyEmail);

  if (resendLimiter) {
    router.post(
      '/resend-verification',
      resendLimiter,
      validate({ body: resendVerificationSchema }),
      controller.resendVerification,
    );
  } else {
    router.post('/resend-verification', validate({ body: resendVerificationSchema }), controller.resendVerification);
  }

  if (loginLimiter) {
    router.post('/login', loginLimiter, validate({ body: loginSchema }), controller.login);
  } else {
    router.post('/login', validate({ body: loginSchema }), controller.login);
  }

  router.post(
    '/forgot-password',
    createPasswordResetLimiter(5),
    validate({ body: forgotPasswordSchema }),
    controller.requestPasswordReset,
  );
  router.post(
    '/reset-password',
    createPasswordResetLimiter(10),
    checkOrigin,
    validate({ body: resetPasswordSchema }),
    controller.resetPassword,
  );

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

  const adminRouter = Router();
  adminRouter.get(
    '/users',
    noStore,
    authorize('admin'),
    validate({ query: listUsersQuerySchema }),
    controller.listUsers,
  );

  adminRouter.patch(
    '/users/:userId/access',
    noStore,
    checkOrigin,
    authorize('admin'),
    validate({
      params: lockUserParamsSchema,
      body: updateUserAccessSchema,
    }),
    controller.updateUserAccess,
  );

  adminRouter.patch(
    '/users/:userId/lock',
    noStore,
    checkOrigin,
    authorize('admin'),
    validate({ params: lockUserParamsSchema }),
    controller.lockUser,
  );

  adminRouter.patch(
    '/users/:userId/unlock',
    noStore,
    checkOrigin,
    authorize('admin'),
    validate({ params: lockUserParamsSchema }),
    controller.unlockUser,
  );

  return { authRouter: router, adminRouter };
}

export function createAuthRouter(options) {
  return createAuthRouters(options).authRouter;
}
