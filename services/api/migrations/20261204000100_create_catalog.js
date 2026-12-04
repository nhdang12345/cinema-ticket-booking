const formatCheck = "format IN ('2D', '3D', 'IMAX')";
const seatTypeCheck = "seat_type IN ('standard', 'vip', 'double')";

function addRecordColumns(table, knex) {
  table.uuid('id').notNullable().primary();
  table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
}

export async function up(knex) {
  // Danh mục độc lập: không phụ thuộc bảng auth hoặc booking.
  await knex.schema.createTable('cinemas', (table) => {
    addRecordColumns(table, knex);
    table.string('name', 100).notNullable();
    table.string('city', 100).notNullable();
    table.string('address', 300).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.check(`char_length(btrim(name)) > 0 AND char_length(btrim(city)) > 0
      AND char_length(btrim(address)) > 0`);
  });

  await knex.schema.createTable('genres', (table) => {
    addRecordColumns(table, knex);
    table.string('name', 80).notNullable().unique();
    table.check("name = btrim(name) AND char_length(name) > 0");
  });

  await knex.schema.createTable('movies', (table) => {
    addRecordColumns(table, knex);
    table.string('title', 200).notNullable();
    table.string('synopsis', 5000).notNullable();
    table.integer('duration_minutes').notNullable();
    table.date('release_date').notNullable();
    table.string('poster_url', 2048).notNullable();
    table.string('trailer_url', 2048).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.check('duration_minutes > 0');
    table.check(`char_length(btrim(title)) > 0 AND char_length(btrim(synopsis)) > 0
      AND char_length(btrim(poster_url)) > 0`);
  });
  await knex.raw('CREATE INDEX movies_release_id_idx ON movies (release_date DESC, id ASC)');

  await knex.schema.createTable('combos', (table) => {
    addRecordColumns(table, knex);
    table.string('name', 100).notNullable();
    table.string('description', 1000).notNullable();
    table.string('image_url', 2048).notNullable();
    table.integer('price').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.check('price > 0');
    table.check(`char_length(btrim(name)) > 0 AND char_length(btrim(description)) > 0
      AND char_length(btrim(image_url)) > 0`);
  });

  await knex.schema.createTable('rooms', (table) => {
    addRecordColumns(table, knex);
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.string('name', 80).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.unique(['cinema_id', 'name']);
    table.check("name = btrim(name) AND char_length(name) > 0");
  });

  await knex.schema.createTable('movie_genres', (table) => {
    table.uuid('movie_id').notNullable().references('id').inTable('movies')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.uuid('genre_id').notNullable().references('id').inTable('genres')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.primary(['movie_id', 'genre_id']);
    table.index(['genre_id', 'movie_id'], 'movie_genres_genre_idx');
  });

  await knex.schema.createTable('price_rules', (table) => {
    addRecordColumns(table, knex);
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.text('format').notNullable();
    table.text('seat_type').notNullable();
    table.integer('amount').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.unique(['cinema_id', 'format', 'seat_type']);
    table.check(formatCheck);
    table.check(seatTypeCheck);
    table.check('amount > 0');
  });

  await knex.schema.createTable('room_formats', (table) => {
    table.uuid('room_id').notNullable().references('id').inTable('rooms')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.text('format').notNullable();
    table.primary(['room_id', 'format']);
    table.check(formatCheck);
  });

  await knex.schema.createTable('seats', (table) => {
    addRecordColumns(table, knex);
    table.uuid('room_id').notNullable().references('id').inTable('rooms')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.string('label', 20).notNullable();
    table.smallint('row_index').notNullable();
    table.smallint('column_index').notNullable();
    table.text('seat_type').notNullable();
    table.unique(['room_id', 'label']);
    table.unique(['room_id', 'row_index', 'column_index']);
    table.check("label = btrim(label) AND char_length(label) > 0");
    table.check('row_index BETWEEN 0 AND 49 AND column_index BETWEEN 0 AND 49');
    table.check(seatTypeCheck);
  });

  await knex.schema.createTable('showtimes', (table) => {
    addRecordColumns(table, knex);
    table.uuid('movie_id').notNullable().references('id').inTable('movies')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.uuid('room_id').notNullable();
    table.text('format').notNullable();
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.timestamp('ends_at', { useTz: true }).notNullable();
    table.text('status').notNullable().defaultTo('draft');
    table.foreign(['room_id', 'format'], 'showtimes_room_format_fk')
      .references(['room_id', 'format']).inTable('room_formats')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.check(formatCheck);
    table.check("status IN ('draft', 'on_sale', 'started', 'completed')");
    table.check('ends_at > starts_at');
    table.index(['room_id', 'starts_at', 'id'], 'showtimes_room_start_idx');
    table.index(['movie_id', 'starts_at', 'id'], 'showtimes_movie_start_idx');
    table.index(['status', 'starts_at', 'id'], 'showtimes_status_start_idx');
  });

  await knex.schema.createTable('showtime_prices', (table) => {
    table.uuid('showtime_id').notNullable().references('id').inTable('showtimes')
      .onUpdate('RESTRICT').onDelete('RESTRICT');
    table.text('seat_type').notNullable();
    table.integer('amount').notNullable();
    table.primary(['showtime_id', 'seat_type']);
    table.check(seatTypeCheck);
    table.check('amount > 0');
  });
}

export async function down(knex) {
  // Không CASCADE: không xóa hộ các bảng phụ thuộc do thành viên khác tạo sau.
  for (const name of [
    'showtime_prices', 'showtimes', 'seats', 'room_formats', 'price_rules',
    'movie_genres', 'rooms', 'combos', 'movies', 'genres', 'cinemas',
  ]) {
    await knex.schema.dropTable(name);
  }
}
