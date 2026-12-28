import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { AppError } from '../../utils/errors.js';
import { toAdminUser, toSafeUser } from './auth.schemas.js';
import {
  generatePasswordResetToken,
  generateRefreshToken,
  generateVerificationToken,
  hashToken,
  signAccessToken,
} from './auth.tokens.js';

const PASSWORD_RESET_TTL_MINUTES = 30;

// Hash giả hợp lệ để chống timing attack khi email không tồn tại
const DUMMY_BCRYPT_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8h7rY8wN0oY3bP7E9l6u1J6k9z8e5W';

/**
 * @param {{
 *   db: import('knex').Knex,
 *   repo: ReturnType<import('./auth.repository.js').createAuthRepository>,
 *   config: any,
 *   mailer: ReturnType<import('./auth.mailer.js').createAuthMailer>,
 *   logger?: any,
 * }} deps
 */
export function createAuthService({ db, repo, config, mailer, logger }) {
  if (!mailer) {
    throw new Error('Thiếu mailer khi khởi tạo authService');
  }

  function getRefreshExpiresAt() {
    return new Date(Date.now() + config.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  }

  async function processResendInBackground(email) {
    const user = await repo.findUserByEmail(email);
    if (!user || user.email_verified_at || user.locked_at) return;

    const pendingMail = await db.transaction(async (trx) => {
      const lockedUser = await repo.findUserByIdForUpdate(user.id, trx);
      if (!lockedUser || lockedUser.email_verified_at || lockedUser.locked_at) return null;

      const inCooldown = await repo.hasRecentEmailVerification(user.id, 60, trx);
      if (inCooldown) return null;

      const hourlyCount = await repo.countEmailVerificationsInLastHour(user.id, trx);
      if (hourlyCount >= 5) return null;

      await repo.revokePendingEmailVerifications(user.id, trx);
      const rawVerifyToken = generateVerificationToken();
      const verification = await repo.insertEmailVerification(
        {
          userId: user.id,
          tokenHash: hashToken(rawVerifyToken),
          ttlHours: config.EMAIL_VERIFICATION_TTL_HOURS,
        },
        trx,
      );
      return {
        verificationId: verification.id,
        to: lockedUser.email,
        fullName: lockedUser.full_name,
        verifyUrl: new URL(`/verify-email#token=${rawVerifyToken}`, config.WEB_BASE_URL).href,
      };
    });

    if (pendingMail) {
      await mailer.sendVerificationEmail(pendingMail);
    }
  }

  async function sendPasswordResetInBackground(email) {
    const user = await repo.findUserByEmail(email);
    if (!user?.email_verified_at || user.locked_at) return;

    const mail = await db.transaction(async (trx) => {
      const lockedUser = await repo.findUserByIdForUpdate(user.id, trx);
      if (!lockedUser?.email_verified_at || lockedUser.locked_at || lockedUser.email.toLowerCase() !== email) {
        return null;
      }
      if (!(await repo.canIssuePasswordReset(user.id, trx))) return null;

      const rawToken = generatePasswordResetToken();
      const reset = await repo.insertPasswordReset({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        ttlMinutes: PASSWORD_RESET_TTL_MINUTES,
      }, trx);

      return {
        resetId: reset.id,
        to: lockedUser.email,
        fullName: lockedUser.full_name,
        resetUrl: new URL(`/reset-password#token=${rawToken}`, config.WEB_BASE_URL).href,
      };
    });

    if (mail) await mailer.sendPasswordResetEmail(mail);
  }

  return {
    /**
     * Đăng ký tài khoản mới. Luôn gán role = 'customer', bỏ qua role client gửi lên.
     */
    async register({ email, password, fullName, phone }) {
      const existing = await repo.findUserByEmail(email);
      if (existing) {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng');
      }

      const rawVerifyToken = generateVerificationToken();
      const verifyTokenHash = hashToken(rawVerifyToken);
      const passwordHash = await bcrypt.hash(password, config.BCRYPT_COST);

      let registration;
      try {
        registration = await db.transaction(async (trx) => {
          const created = await repo.createUser({ email, passwordHash, fullName, phone }, trx);
          const verification = await repo.insertEmailVerification(
            {
              userId: created.id,
              tokenHash: verifyTokenHash,
              ttlHours: config.EMAIL_VERIFICATION_TTL_HOURS,
            },
            trx,
          );
          return { user: created, verificationId: verification.id };
        });
      } catch (err) {
        if (err?.code === '23505' && err?.constraint === 'users_email_lower_unique') {
          throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng');
        }
        throw err;
      }

      const { user, verificationId } = registration;
      const verifyUrl = new URL(`/verify-email#token=${rawVerifyToken}`, config.WEB_BASE_URL).href;
      const { sent: emailSent } = await mailer.sendVerificationEmail({
        verificationId,
        to: user.email,
        fullName: user.full_name,
        verifyUrl,
      });

      return { user: toSafeUser(user), emailSent };
    },

    /**
     * Xác thực email từ token (khóa users trước email_verifications để chống deadlock).
     */
    async verifyEmail(rawToken) {
      const tokenHash = hashToken(rawToken);

      const outcome = await db.transaction(async (trx) => {
        const preview = await repo.findEmailVerificationByHash(tokenHash, trx);
        if (!preview) return { status: 'INVALID' };

        const user = await repo.findUserByIdForUpdate(preview.user_id, trx);
        if (!user || user.locked_at) return { status: 'INVALID' };

        const record = await repo.findEmailVerificationByHashForUpdate(tokenHash, trx);
        if (!record) return { status: 'INVALID' };

        if (user.email_verified_at !== null && (record.used_at !== null || record.revoked_at !== null)) {
          return { status: 'OK', alreadyVerified: true };
        }

        const isValid = await repo.isEmailVerificationValid(record.id, trx);
        if (!isValid) return { status: 'INVALID' };

        await repo.markEmailVerificationUsed(record.id, trx);
        await repo.revokePendingEmailVerifications(user.id, trx);
        await repo.markUserEmailVerified(user.id, trx);
        return { status: 'OK', alreadyVerified: false };
      });

      if (outcome.status !== 'OK') {
        throw new AppError(400, 'INVALID_VERIFICATION_TOKEN', 'Liên kết xác thực không hợp lệ hoặc đã hết hạn');
      }

      return { verified: true, alreadyVerified: outcome.alreadyVerified };
    },

    /**
     * Gửi lại email xác thực (chạy nền để thời gian phản hồi đồng đều cho mọi nhánh).
     */
    async resendVerification(email) {
      processResendInBackground(email).catch((err) => {
        logger?.error({ err, action: 'resend_verification' }, 'Lỗi khi xử lý gửi lại email xác thực');
      });

      return {
        message: 'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực.',
      };
    },

    /**
     * Đăng nhập: luôn thực hiện bcrypt.compare kể cả khi email không tồn tại.
     */
    async login({ email, password }) {
      const user = await repo.findUserByEmail(email);
      const hashToCompare = user ? user.password_hash : DUMMY_BCRYPT_HASH;
      const passwordOk = await bcrypt.compare(password, hashToCompare);

      if (!user || !passwordOk) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
      }

      const { lockedUser, rawRefreshToken } = await db.transaction(async (trx) => {
        const lockedUser = await repo.findUserByIdForUpdate(user.id, trx);

        if (!lockedUser || lockedUser.password_hash !== hashToCompare) {
          throw new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
        }

        if (lockedUser.locked_at) {
          throw new AppError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa');
        }

        if (config.REQUIRE_EMAIL_VERIFICATION && !lockedUser.email_verified_at) {
          throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Tài khoản chưa xác thực email');
        }

        const rawRefreshToken = generateRefreshToken();
        const tokenHash = hashToken(rawRefreshToken);
        const familyId = randomUUID();

        await repo.insertRefreshToken({
          userId: lockedUser.id,
          familyId,
          tokenHash,
          expiresAt: getRefreshExpiresAt(),
        }, trx);

        return { lockedUser, rawRefreshToken };
      });

      const accessToken = await signAccessToken(lockedUser, config);
      return {
        accessToken,
        rawRefreshToken,
        user: toSafeUser(lockedUser),
      };
    },

    /**
     * Xoay vòng refresh token:
     * - Nếu phát hiện dùng lại token cũ (used_at != null hoặc revoked_at != null):
     *   thu hồi cả họ token bên trong transaction và KHÔNG ném lỗi trong transaction
     *   để đảm bảo việc thu hồi được commit, sau đó mới ném 401 ra ngoài.
     */
    async refresh(rawRefreshToken) {
      if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
        throw new AppError(401, 'UNAUTHORIZED', 'Thiếu refresh token');
      }

      const tokenHash = hashToken(rawRefreshToken);

      const outcome = await db.transaction(async (trx) => {
        const preview = await repo.findRefreshTokenByHash(tokenHash, trx);
        if (!preview) {
          return { status: 'INVALID' };
        }

        // Khóa user trước khóa nhóm để phối hợp với thao tác thu hồi mọi phiên.
        const user = await repo.findUserByIdForUpdate(preview.user_id, trx);
        if (!user) {
          return { status: 'USER_INVALID' };
        }

        await repo.lockRefreshTokenFamily(preview.family_id, trx);
        const tokenRow = await repo.findRefreshTokenByHashForUpdate(tokenHash, trx);
        if (!tokenRow) {
          return { status: 'INVALID' };
        }

        const now = new Date();
        if (tokenRow.revoked_at !== null || tokenRow.used_at !== null) {
          await repo.revokeTokenFamily(tokenRow.family_id, now, trx);
          return { status: 'REUSE_DETECTED' };
        }

        if (new Date(tokenRow.expires_at) <= now) {
          return { status: 'EXPIRED' };
        }

        if (user.locked_at) {
          await repo.revokeTokenFamily(tokenRow.family_id, now, trx);
          return { status: 'USER_INVALID' };
        }

        const nextRawRefreshToken = generateRefreshToken();
        const nextTokenHash = hashToken(nextRawRefreshToken);
        const inserted = await repo.insertRefreshToken(
          {
            userId: user.id,
            familyId: tokenRow.family_id,
            tokenHash: nextTokenHash,
            expiresAt: getRefreshExpiresAt(),
          },
          trx,
        );
        await repo.markRefreshTokenUsed(tokenRow.id, inserted.id, now, trx);

        return {
          status: 'OK',
          user,
          rawRefreshToken: nextRawRefreshToken,
        };
      });

      if (outcome.status !== 'OK') {
        throw new AppError(401, 'UNAUTHORIZED', 'Refresh token không hợp lệ hoặc đã hết hạn');
      }

      const accessToken = await signAccessToken(outcome.user, config);
      return {
        accessToken,
        rawRefreshToken: outcome.rawRefreshToken,
        user: toSafeUser(outcome.user),
      };
    },

    /**
     * Đăng xuất idempotent: thu hồi họ token nếu có cookie hợp lệ.
     */
    async logout(rawRefreshToken) {
      if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
        return;
      }
      const tokenHash = hashToken(rawRefreshToken);
      await db.transaction(async (trx) => {
        const tokenRow = await repo.findRefreshTokenByHash(tokenHash, trx);
        if (!tokenRow) return;

        await repo.lockRefreshTokenFamily(tokenRow.family_id, trx);
        await repo.revokeTokenFamily(tokenRow.family_id, new Date(), trx);
      });
    },

    /**
     * Lấy thông tin người dùng hiện tại.
     */
    async getMe(userId) {
      const user = await repo.findUserById(userId);
      if (!user || user.locked_at) {
        throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không hợp lệ hoặc đã bị khóa');
      }
      return { user: toSafeUser(user) };
    },

    requestPasswordReset(email) {
      void sendPasswordResetInBackground(email).catch(() => {
        logger?.error('Không xử lý được yêu cầu đặt lại mật khẩu');
      });
      return { message: 'Nếu email đủ điều kiện, bạn sẽ nhận được liên kết đặt lại mật khẩu.' };
    },

    async resetPassword({ token, newPassword }) {
      const invalid = () => new AppError(
        400,
        'INVALID_PASSWORD_RESET_TOKEN',
        'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
      );
      const preview = await repo.findValidPasswordReset(hashToken(token));
      if (!preview) throw invalid();

      const passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_COST);
      await db.transaction(async (trx) => {
        const user = await repo.findUserByIdForUpdate(preview.user_id, trx);
        if (!user?.email_verified_at || user.locked_at) throw invalid();
        if (!(await repo.consumePasswordReset(preview.id, trx))) throw invalid();

        await repo.updatePasswordHash(user.id, passwordHash, trx);
        await repo.revokePendingPasswordResets(user.id, trx);
        await repo.revokeUserRefreshTokens(user.id, trx);
      });
    },

    async logoutAll(userId) {
      await db.transaction(async (trx) => {
        const user = await repo.findUserByIdForUpdate(userId, trx);

        if (!user) {
          throw new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ');
        }

        await repo.revokeUserRefreshTokens(user.id, trx);
      });
    },

    async changePassword(userId, { currentPassword, newPassword }) {
      await db.transaction(async (trx) => {
        const user = await repo.findUserByIdForUpdate(userId, trx);

        if (!user || user.locked_at) {
          throw new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập không hợp lệ');
        }

        const passwordOk = await bcrypt.compare(currentPassword, user.password_hash);

        if (!passwordOk) {
          throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng');
        }

        const passwordHash = await bcrypt.hash(newPassword, config.BCRYPT_COST);
        await repo.updatePasswordHash(user.id, passwordHash, trx);
        await repo.revokePendingPasswordResets(user.id, trx);
        await repo.revokeUserRefreshTokens(user.id, trx);
      });
    },

    async listUsers(input) {
      const { page, pageSize } = input;
      const { rows, total } = await repo.listUsers(input);

      return {
        data: rows.map(toAdminUser),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },

    async updateUserAccess(userId, access) {
      try {
        return await db.transaction(async (trx) => {
          const user = await repo.findUserByIdForUpdate(userId, trx);

          if (!user) {
            throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
          }

          if (user.role === 'admin') {
            throw new AppError(403, 'CANNOT_UPDATE_ADMIN', 'Không thể đổi quyền tài khoản quản trị viên');
          }

          if (user.role === access.role && user.cinema_id === access.cinemaId) {
            return { data: toAdminUser(user) };
          }

          const updatedUser = await repo.updateUserAccess(user.id, access, trx);
          await repo.revokeUserRefreshTokens(user.id, trx);

          return { data: toAdminUser(updatedUser) };
        });
      } catch (err) {
        if (err?.code === '23503' && err?.constraint === 'users_cinema_id_fk') {
          throw new AppError(404, 'CINEMA_NOT_FOUND', 'Không tìm thấy cụm rạp');
        }

        throw err;
      }
    },

    async lockUser(userId, actorUserId) {
      if (userId.toLowerCase() === actorUserId.toLowerCase()) {
        throw new AppError(403, 'CANNOT_LOCK_SELF', 'Không thể tự khóa tài khoản của mình');
      }

      await db.transaction(async (trx) => {
        const user = await repo.findUserByIdForUpdate(userId, trx);

        if (!user) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
        }

        if (user.role === 'admin') {
          throw new AppError(403, 'CANNOT_LOCK_ADMIN', 'Không thể khóa tài khoản quản trị viên');
        }

        await repo.markUserLocked(user.id, trx);
        await repo.revokeUserRefreshTokens(user.id, trx);
      });
    },

    async unlockUser(userId) {
      await db.transaction(async (trx) => {
        const user = await repo.findUserByIdForUpdate(userId, trx);

        if (!user) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
        }

        if (user.role === 'admin') {
          throw new AppError(
            403,
            'CANNOT_UNLOCK_ADMIN',
            'Không thể mở khóa tài khoản quản trị viên',
          );
        }

        await repo.markUserUnlocked(user.id, trx);
      });
    },
  };
}
