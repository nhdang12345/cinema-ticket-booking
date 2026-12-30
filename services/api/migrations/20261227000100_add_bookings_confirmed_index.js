// Báo cáo lọc đơn đã xác nhận theo thời điểm xác nhận.
export async function up(knex) {
  await knex.raw(`CREATE INDEX bookings_confirmed_at_idx
    ON bookings (confirmed_at) WHERE status = 'confirmed'`);
}

export async function down(knex) {
  await knex.raw('DROP INDEX bookings_confirmed_at_idx');
}
