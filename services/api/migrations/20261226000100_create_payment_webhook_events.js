export async function up(knex) {
  await knex.schema.createTable('payment_webhook_events', (table) => {
    table.uuid('event_id').primary();
    table.jsonb('payload').notNullable();
    table.timestamp('received_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTable('payment_webhook_events');
}
