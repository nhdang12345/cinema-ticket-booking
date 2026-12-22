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

    async findUserByIdForUpdate(userId, trx) {
      return trx('users').where({ id: userId }).forUpdate().first();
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
  };
}
