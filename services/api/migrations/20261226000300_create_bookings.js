const seatTypeCheck = "seat_type IN ('standard', 'vip', 'double')";

export async function up(knex) {
  const timestamp = (table, name) => table.timestamp(name, { useTz: true });
  const bookingFk = (table) => table.uuid('booking_id').notNullable()
    .references('id').inTable('bookings').onUpdate('RESTRICT').onDelete('RESTRICT');

  await knex.schema.createTable('bookings', (table) => {
    table.uuid('id').notNullable().primary();
    table.string('booking_code', 12).notNullable().unique();
    // Mỗi lượt giữ ghế chỉ thành tối đa một đơn.
    table.uuid('hold_id').notNullable().unique();
    table.uuid('showtime_id').notNullable();
    table.foreign(['hold_id', 'showtime_id']).references(['id', 'showtime_id']).inTable('seat_holds')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.uuid('idempotency_key').notNullable();
    table.string('request_hash', 64).notNullable();
    table.string('contact_name', 150).notNullable();
    table.string('contact_email', 254).notNullable();
    table.string('contact_phone', 20).nullable();
    table.text('status').notNullable().defaultTo('pending_payment');
    table.text('refund_status').notNullable().defaultTo('none');
    table.integer('seat_total').notNullable();
    table.integer('combo_total').notNullable();
    table.integer('total_amount').notNullable();
    timestamp(table, 'payment_expires_at').notNullable();
    // Phiên do Payment tạo; Core chỉ giữ ID và URL.
    table.uuid('payment_id').nullable().unique();
    table.string('checkout_url', 2048).nullable();
    // Đã nhận được tiền, kể cả khi thanh toán về muộn và phải hoàn.
    timestamp(table, 'paid_at').nullable();
    timestamp(table, 'confirmed_at').nullable();
    timestamp(table, 'cancelled_at').nullable();
    timestamp(table, 'created_at').notNullable().defaultTo(knex.fn.now());
    table.check("status IN ('pending_payment', 'confirmed', 'payment_failed', 'expired', 'cancelled')");
    table.check("refund_status IN ('none', 'pending', 'refunded', 'failed')");
    table.check("refund_status = 'none' OR paid_at IS NOT NULL");
    table.check("status <> 'confirmed' OR (paid_at IS NOT NULL AND confirmed_at IS NOT NULL)");
    table.check('seat_total > 0 AND combo_total >= 0 AND total_amount = seat_total + combo_total');
    table.index(['user_id', 'created_at', 'id'], 'bookings_user_created_idx');
    table.index(['showtime_id', 'created_at', 'id'], 'bookings_showtime_created_idx');
  });
  await knex.raw(`CREATE INDEX bookings_pending_expiry_idx
    ON bookings (payment_expires_at, id) WHERE status = 'pending_payment'`);

  await knex.schema.createTable('booking_seats', (table) => {
    bookingFk(table);
    table.uuid('seat_id').notNullable().references('id').inTable('seats')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.string('label', 20).notNullable();
    table.text('seat_type').notNullable();
    table.integer('unit_price').notNullable();
    table.primary(['booking_id', 'seat_id']);
    table.check(seatTypeCheck);
    table.check('unit_price > 0');
  });

  await knex.schema.createTable('booking_combos', (table) => {
    bookingFk(table);
    table.uuid('combo_id').notNullable().references('id').inTable('combos')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.string('name', 100).notNullable();
    table.integer('unit_price').notNullable();
    table.integer('quantity').notNullable();
    table.primary(['booking_id', 'combo_id']);
    table.check('unit_price > 0 AND quantity > 0');
  });

  await knex.schema.createTable('tickets', (table) => {
    table.uuid('id').notNullable().primary();
    table.uuid('booking_id').notNullable();
    table.uuid('seat_id').notNullable();
    table.foreign(['booking_id', 'seat_id']).references(['booking_id', 'seat_id']).inTable('booking_seats')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.unique(['booking_id', 'seat_id']);
    // Chỉ lưu hash; token QR được tính lại khi gửi email.
    table.string('qr_token_hash', 64).notNullable().unique();
    table.text('status').notNullable().defaultTo('issued');
    timestamp(table, 'checked_in_at').nullable();
    table.uuid('checked_in_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    timestamp(table, 'created_at').notNullable().defaultTo(knex.fn.now());
    table.check("status IN ('issued', 'checked_in', 'void')");
    table.check("(status = 'checked_in') = (checked_in_at IS NOT NULL)");
  });

  // Việc gọi service khác, ghi cùng transaction với đơn rồi thử lại cho tới khi xong.
  await knex.schema.createTable('booking_jobs', (table) => {
    bookingFk(table);
    table.text('kind').notNullable();
    table.integer('attempts').notNullable().defaultTo(0);
    timestamp(table, 'next_attempt_at').notNullable().defaultTo(knex.fn.now());
    timestamp(table, 'finished_at').nullable();
    table.primary(['booking_id', 'kind']);
    table.check("kind IN ('ticket_email', 'refund')");
  });
  await knex.raw(`CREATE INDEX booking_jobs_due_idx
    ON booking_jobs (next_attempt_at, booking_id) WHERE finished_at IS NULL`);
}

export async function down(knex) {
  for (const name of ['booking_jobs', 'tickets', 'booking_combos', 'booking_seats', 'bookings']) {
    await knex.schema.dropTable(name);
  }
}
