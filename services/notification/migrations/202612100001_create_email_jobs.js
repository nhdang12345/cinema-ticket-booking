export async function up(db) {
  await db.schema.createTable('email_jobs', (table) => {
    table.uuid('id').primary();
    table.string('idempotency_key', 128).notNullable().unique();
    table.string('payload_hash', 64).notNullable();
    table.jsonb('payload').nullable();
    table.enu('status', ['queued', 'sent', 'failed']).notNullable().defaultTo('queued');
    table.integer('attempts').notNullable().defaultTo(0);
    table.timestamp('next_attempt_at', { useTz: true }).notNullable().defaultTo(db.fn.now());
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(db.fn.now());
    table.index(['status', 'next_attempt_at', 'id']);
  });
}

export async function down(db) {
  await db.schema.dropTable('email_jobs');
}
