export async function up(db) {
  await db.schema.alterTable('payment_sessions', (table) => {
    table.timestamp('refunded_at', { useTz: true }).nullable();
    table.string('refund_reason', 200).nullable();
    table.check(`
      (refunded_at is null and refund_reason is null)
      or (refunded_at is not null and refund_reason is not null and status = 'succeeded')
    `, [], 'payment_sessions_refund_check');
  });
}

export async function down(db) {
  await db.schema.alterTable('payment_sessions', (table) => {
    table.dropChecks('payment_sessions_refund_check');
    table.dropColumns('refunded_at', 'refund_reason');
  });
}
