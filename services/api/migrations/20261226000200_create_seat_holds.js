export async function up(knex) {
  await knex.schema.createTable('seat_holds', (table) => {
    table.uuid('id').notNullable().primary();
    table.uuid('showtime_id').notNullable().references('id').inTable('showtimes')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    // NULL là khách vãng lai; quyền sở hữu khi đó chỉ dựa vào hold token.
    table.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    // Chỉ lưu hash của token và IP.
    table.string('token_hash', 64).notNullable().unique();
    table.string('ip_hash', 64).notNullable();
    table.uuid('idempotency_key').notNullable();
    table.text('status').notNullable().defaultTo('active');
    // NULL nghĩa là đã bán hẳn: D6 đặt khi đơn được xác nhận.
    table.timestamp('expires_at', { useTz: true }).nullable();
    // Hạn lúc tạo, giữ nguyên để gửi lại Idempotency-Key trả đúng kết quả đầu.
    table.timestamp('initial_expires_at', { useTz: true }).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(['id', 'showtime_id']);
    table.check("status IN ('active', 'released', 'converted')");
    table.check("expires_at IS NOT NULL OR status = 'converted'");
  });
  await knex.raw(`CREATE UNIQUE INDEX seat_holds_idempotency_idx
    ON seat_holds (user_id, idempotency_key) NULLS NOT DISTINCT`);
  await knex.raw(`CREATE INDEX seat_holds_active_ip_idx
    ON seat_holds (ip_hash, expires_at) WHERE status = 'active'`);
  await knex.raw(`CREATE INDEX seat_holds_active_user_idx
    ON seat_holds (user_id, expires_at) WHERE status = 'active'`);

  await knex.schema.createTable('seat_hold_seats', (table) => {
    table.uuid('hold_id').notNullable();
    table.uuid('showtime_id').notNullable();
    table.uuid('seat_id').notNullable().references('id').inTable('seats')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.boolean('is_active').notNullable().defaultTo(true);
    table.primary(['hold_id', 'seat_id']);
    table.foreign(['hold_id', 'showtime_id']).references(['id', 'showtime_id']).inTable('seat_holds')
      .onUpdate('RESTRICT').onDelete('CASCADE');
  });
  // Chốt chặn cuối ở CSDL: mỗi cặp suất–ghế chỉ có một lượt chiếm.
  await knex.raw(`CREATE UNIQUE INDEX seat_hold_seats_claim_idx
    ON seat_hold_seats (showtime_id, seat_id) WHERE is_active`);
}

export async function down(knex) {
  await knex.schema.dropTable('seat_hold_seats');
  await knex.schema.dropTable('seat_holds');
}
