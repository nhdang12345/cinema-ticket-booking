export async function up(db) {
  await db.schema.alterTable('payment_events', (table) => {
    table.integer('attempts').notNullable().defaultTo(0);
    table.timestamp('next_attempt_at', { useTz: true }).notNullable().defaultTo(db.fn.now());
    table.timestamp('delivered_at', { useTz: true }).nullable();
    table.index(['next_attempt_at', 'id'], 'payment_events_undelivered_idx', {
      predicate: db.whereNull('delivered_at'),
    });
  });
}

export async function down(db) {
  await db.schema.alterTable('payment_events', (table) => {
    table.dropIndex(['next_attempt_at', 'id'], 'payment_events_undelivered_idx');
    table.dropColumns('attempts', 'next_attempt_at', 'delivered_at');
  });
}
