/**
 * Migration: tạo bảng users và refresh_tokens cho module xác thực & phân quyền (TV1).
 * Lưu ý: không thêm FK cho users.cinema_id vì bảng cinemas do TV2 tạo sau.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email', 255).notNullable();
    table.string('password_hash', 255).notNullable();
    table.string('full_name', 150).notNullable();
    table.string('phone', 20).nullable();
    table.string('role', 20).notNullable().defaultTo('customer');
    table.uuid('cinema_id').nullable();
    table.timestamp('email_verified_at', { useTz: true }).nullable();
    table.timestamp('locked_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.raw('CREATE UNIQUE INDEX users_email_lower_unique ON users (LOWER(email))');
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('customer', 'staff', 'manager', 'admin'))",
  );
  await knex.raw(
    "ALTER TABLE users ADD CONSTRAINT users_cinema_required_check CHECK (role NOT IN ('staff', 'manager') OR cinema_id IS NOT NULL)",
  );

  await knex.schema.createTable('refresh_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('family_id').notNullable();
    table.string('token_hash', 64).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('used_at', { useTz: true }).nullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table
      .uuid('replaced_by_id')
      .nullable()
      .references('id')
      .inTable('refresh_tokens')
      .onDelete('SET NULL');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id'], 'refresh_tokens_user_id_idx');
    table.index(['family_id'], 'refresh_tokens_family_id_idx');
  });
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('refresh_tokens');
  await knex.schema.dropTableIfExists('users');
}
