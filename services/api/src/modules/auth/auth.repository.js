/**
 * Repository truy vấn bảng users và refresh_tokens qua Knex (tham số ràng buộc).
 * @param {import('knex').Knex} db
 */
export function createAuthRepository(db) {
  return {
    async findUserByEmail(email, trx = db) {
      return trx('users').whereRaw('LOWER(email) = LOWER(?)', [email]).first();
    },

    async findUserById(id, trx = db) {
      return trx('users').where({ id }).first();
    },

    async createUser({ email, passwordHash, fullName, phone }, trx = db) {
      const [user] = await trx('users')
        .insert({
          email: email.toLowerCase(),
          password_hash: passwordHash,
          full_name: fullName,
          phone: phone ?? null,
          role: 'customer',
          cinema_id: null,
        })
        .returning('*');
      return user;
    },

    async findRefreshTokenByHash(tokenHash, trx = db) {
      return trx('refresh_tokens').where({ token_hash: tokenHash }).first();
    },

    async lockRefreshTokenFamily(familyId, trx) {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
        `refresh_token_family:${familyId}`,
      ]);
    },

    async findRefreshTokenByHashForUpdate(tokenHash, trx) {
      return trx('refresh_tokens').where({ token_hash: tokenHash }).forUpdate().first();
    },

    async insertRefreshToken({ userId, familyId, tokenHash, expiresAt }, trx = db) {
      const [row] = await trx('refresh_tokens')
        .insert({
          user_id: userId,
          family_id: familyId,
          token_hash: tokenHash,
          expires_at: expiresAt,
        })
        .returning('*');
      return row;
    },

    async markRefreshTokenUsed(id, replacedById, usedAt, trx) {
      return trx('refresh_tokens').where({ id }).update({
        used_at: usedAt,
        replaced_by_id: replacedById,
      });
    },

    async revokeTokenFamily(familyId, revokedAt, trx = db) {
      return trx('refresh_tokens')
        .where({ family_id: familyId })
        .whereNull('revoked_at')
        .update({ revoked_at: revokedAt });
    },

    async findUserByIdForUpdate(id, trx) {
      return trx('users').where({ id }).forUpdate().first();
    },

    async insertEmailVerification({ userId, tokenHash, ttlHours }, trx = db) {
      const [row] = await trx('email_verifications')
        .insert({
          user_id: userId,
          token_hash: tokenHash,
          expires_at: trx.raw("NOW() + (? * INTERVAL '1 hour')", [ttlHours]),
        })
        .returning('*');
      return row;
    },

    async findEmailVerificationByHash(tokenHash, trx = db) {
      return trx('email_verifications').where({ token_hash: tokenHash }).first();
    },

    async findEmailVerificationByHashForUpdate(tokenHash, trx) {
      return trx('email_verifications').where({ token_hash: tokenHash }).forUpdate().first();
    },

    async hasRecentEmailVerification(userId, cooldownSeconds, trx) {
      const row = await trx('email_verifications')
        .where({ user_id: userId })
        .whereRaw("created_at > NOW() - (? * INTERVAL '1 second')", [cooldownSeconds])
        .first('id');
      return Boolean(row);
    },

    async countEmailVerificationsInLastHour(userId, trx) {
      const row = await trx('email_verifications')
        .where({ user_id: userId })
        .whereRaw("created_at > NOW() - INTERVAL '1 hour'")
        .count('id as total')
        .first();
      return Number(row?.total ?? 0);
    },

    async isEmailVerificationValid(id, trx) {
      const row = await trx('email_verifications')
        .where({ id })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .whereRaw('expires_at > NOW()')
        .first('id');
      return Boolean(row);
    },

    async markEmailVerificationUsed(id, trx) {
      return trx('email_verifications').where({ id }).update({ used_at: trx.fn.now() });
    },

    async revokePendingEmailVerifications(userId, trx) {
      return trx('email_verifications')
        .where({ user_id: userId })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .update({ revoked_at: trx.fn.now() });
    },

    async markUserEmailVerified(userId, trx) {
      return trx('users')
        .where({ id: userId })
        .update({
          email_verified_at: trx.raw('COALESCE(email_verified_at, NOW())'),
          updated_at: trx.fn.now(),
        });
    },

    async canIssuePasswordReset(userId, trx) {
      const { hourly, recent } = await trx('password_resets')
        .where({ user_id: userId })
        .whereRaw("created_at > clock_timestamp() - INTERVAL '1 hour'")
        .select(
          trx.raw('count(*) as hourly'),
          trx.raw("count(*) FILTER (WHERE created_at > clock_timestamp() - INTERVAL '1 minute') as recent"),
        )
        .first();
      return Number(recent) === 0 && Number(hourly) < 5;
    },

    async insertPasswordReset({ userId, tokenHash, ttlMinutes }, trx) {
      const [reset] = await trx('password_resets').insert({
        user_id: userId,
        token_hash: tokenHash,
        expires_at: trx.raw("clock_timestamp() + (? * INTERVAL '1 minute')", [ttlMinutes]),
      }).returning('id');
      return reset;
    },

    findValidPasswordReset(tokenHash) {
      return db('password_resets')
        .where({ token_hash: tokenHash })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .whereRaw('expires_at > clock_timestamp()')
        .first('id', 'user_id');
    },

    async consumePasswordReset(id, trx) {
      const changed = await trx('password_resets')
        .where({ id })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .whereRaw('expires_at > clock_timestamp()')
        .update({ used_at: trx.raw('clock_timestamp()') });
      return changed === 1;
    },

    async revokePendingPasswordResets(userId, trx) {
      await trx('password_resets')
        .where({ user_id: userId })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .update({ revoked_at: trx.raw('clock_timestamp()') });
    },

    async revokeUserRefreshTokens(userId, trx) {
      return trx('refresh_tokens')
        .where({ user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: trx.fn.now() });
    },

    async updatePasswordHash(userId, passwordHash, trx) {
      return trx('users')
        .where({ id: userId })
        .update({
          password_hash: passwordHash,
          updated_at: trx.fn.now(),
        });
    },

    async markUserLocked(userId, trx) {
      return trx('users')
        .where({ id: userId })
        .whereNull('locked_at')
        .update({
          locked_at: trx.fn.now(),
          updated_at: trx.fn.now(),
        });
    },

    async markUserUnlocked(userId, trx) {
      return trx('users')
        .where({ id: userId })
        .whereNotNull('locked_at')
        .update({
          locked_at: null,
          updated_at: trx.fn.now(),
        });
    },

    async listUsers({ page, pageSize, q, role, cinemaId, status }) {
      const filtered = db('users');

      if (q) {
        const escaped = q.replace(/[\\%_]/g, '\\$&');
        const pattern = `%${escaped}%`;
        filtered.where(function matchNameOrEmail() {
          this.whereILike('full_name', pattern).orWhereILike('email', pattern);
        });
      }

      if (role) filtered.where({ role });
      if (cinemaId) filtered.where({ cinema_id: cinemaId });
      if (status === 'active') filtered.whereNull('locked_at');
      if (status === 'locked') filtered.whereNotNull('locked_at');

      const rowsQuery = filtered.clone()
        .select(
          'id', 'email', 'full_name', 'phone', 'role', 'cinema_id',
          'email_verified_at', 'locked_at', 'created_at', 'updated_at',
        )
        .orderBy('created_at', 'desc')
        .orderBy('id', 'asc')
        .limit(pageSize)
        .offset((page - 1) * pageSize);
      const countQuery = filtered.clone().count({ total: 'id' }).first();
      const [rows, { total }] = await Promise.all([rowsQuery, countQuery]);

      return { rows, total: Number(total) };
    },

    async updateUserAccess(userId, { role, cinemaId }, trx) {
      const [user] = await trx('users')
        .where({ id: userId })
        .update({
          role,
          cinema_id: cinemaId,
          updated_at: trx.fn.now(),
        })
        .returning('*');

      return user;
    },
  };
}
