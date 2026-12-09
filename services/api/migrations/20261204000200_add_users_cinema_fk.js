/**
 * Migration: thêm khóa ngoại users.cinema_id -> cinemas.id sau khi TV2 đã tạo bảng cinemas.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('users', (table) => {
    table
      .foreign('cinema_id', 'users_cinema_id_fk')
      .references('id')
      .inTable('cinemas')
      .onDelete('RESTRICT');
  });
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.alterTable('users', (table) => {
    table.dropForeign('cinema_id', 'users_cinema_id_fk');
  });
}
