export async function up(db) {
  await db.schema.createTable('payment_sessions', (table) => {
    table.uuid('id').primary();
    table.uuid('booking_id').notNullable().unique();
    table.string('idempotency_key', 128).notNullable().unique();
    table.string('checkout_token', 43).notNullable().unique();
    table.integer('amount').notNullable().checkPositive();
    table.enu('currency', ['VND']).notNullable();
    table.enu('status', ['pending', 'succeeded', 'failed', 'expired']).notNullable().defaultTo('pending');
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('finished_at', { useTz: true }).nullable();
    table.check(`
      (status = 'pending' and finished_at is null)
      or (status in ('succeeded', 'failed') and finished_at is not null and finished_at < expires_at)
      or (status = 'expired' and finished_at is not null and finished_at >= expires_at)
    `);
    table.index(['status', 'expires_at', 'id']);
  });

  await db.schema.createTable('payment_events', (table) => {
    table.uuid('id').primary();
    table.uuid('payment_id').notNullable().unique().references('id').inTable('payment_sessions');
    table.jsonb('payload').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable();
  });
}

export async function down(db) {
  await db.schema.dropTable('payment_events');
  await db.schema.dropTable('payment_sessions');
}
