export const REFRESH_COOKIE_NAME = 'refresh_token';

/**
 * @param {ReturnType<import('./auth.service.js').createAuthService>} service
 * @param {{ COOKIE_SECURE: boolean, REFRESH_COOKIE_PATH: string, JWT_REFRESH_TTL_DAYS: number }} config
 */
export function createAuthController(service, config) {
  const cookieOptions = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'strict',
    path: config.REFRESH_COOKIE_PATH,
    maxAge: config.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
  };

  const clearCookieOptions = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'strict',
    path: config.REFRESH_COOKIE_PATH,
  };

  return {
    async register(req, res, next) {
      try {
        const result = await service.register(req.valid.body);
        return res.status(201).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async login(req, res, next) {
      try {
        const { accessToken, rawRefreshToken, user } = await service.login(req.valid.body);
        res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, cookieOptions);
        return res.status(200).json({ accessToken, user });
      } catch (err) {
        return next(err);
      }
    },

    async refresh(req, res, next) {
      try {
        const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
        const { accessToken, rawRefreshToken, user } = await service.refresh(rawToken);
        res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, cookieOptions);
        return res.status(200).json({ accessToken, user });
      } catch (err) {
        res.clearCookie(REFRESH_COOKIE_NAME, clearCookieOptions);
        return next(err);
      }
    },

    async logout(req, res, next) {
      try {
        const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
        await service.logout(rawToken);
        res.clearCookie(REFRESH_COOKIE_NAME, clearCookieOptions);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },

    async verifyEmail(req, res, next) {
      try {
        const result = await service.verifyEmail(req.valid.body.token);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async resendVerification(req, res, next) {
      try {
        const result = await service.resendVerification(req.valid.body.email);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async me(req, res, next) {
      try {
        const result = await service.getMe(req.user.id);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    requestPasswordReset(req, res, next) {
      try {
        const result = service.requestPasswordReset(req.valid.body.email);
        return res.status(202).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async resetPassword(req, res, next) {
      try {
        await service.resetPassword(req.valid.body);
        res.clearCookie(REFRESH_COOKIE_NAME, clearCookieOptions);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },

    async logoutAll(req, res, next) {
      try {
        await service.logoutAll(req.auth.userId);
        res.clearCookie(REFRESH_COOKIE_NAME, clearCookieOptions);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },

    async changePassword(req, res, next) {
      try {
        await service.changePassword(req.auth.userId, req.valid.body);
        res.clearCookie(REFRESH_COOKIE_NAME, clearCookieOptions);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },

    async listUsers(req, res, next) {
      try {
        const result = await service.listUsers(req.valid.query);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async updateUserAccess(req, res, next) {
      try {
        const { userId } = req.valid.params;
        const result = await service.updateUserAccess(userId, req.valid.body);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    async lockUser(req, res, next) {
      try {
        await service.lockUser(req.valid.params.userId, req.auth.userId);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },

    async unlockUser(req, res, next) {
      try {
        await service.unlockUser(req.valid.params.userId);
        return res.status(204).send();
      } catch (err) {
        return next(err);
      }
    },
  };
}
