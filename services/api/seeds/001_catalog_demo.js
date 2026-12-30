import { buildDemoCatalog } from '../src/demo-catalog.js';

const catalogTables = [
  'cinemas', 'genres', 'movies', 'combos', 'rooms', 'movie_genres',
  'price_rules', 'room_formats', 'seats', 'showtimes', 'showtime_prices',
];
const tableIdentifiers = catalogTables.map(() => '??').join(', ');

async function insertCatalog(trx, referenceTime) {
  if (referenceTime === undefined) {
    const { rows: [clock] } = await trx.raw('SELECT clock_timestamp() AS now');
    referenceTime = new Date(clock.now);
  }
  for (const [table, records] of Object.entries(buildDemoCatalog(referenceTime))) {
    await trx(table).insert(records);
  }
}

export async function seed(knex) {
  await knex.transaction(async (trx) => {
    // Tuần tự hóa kiểm tra rỗng và nạp dữ liệu giữa các tiến trình khởi động.
    await trx.raw(`LOCK TABLE ${tableIdentifiers} IN SHARE ROW EXCLUSIVE MODE`, catalogTables);
    for (const table of catalogTables) {
      if (await trx(table).first(trx.raw('1 AS present'))) return;
    }
    await insertCatalog(trx);
  });
}

export async function resetCatalog(knex, referenceTime) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Không được reset catalog trong production');
  }
  await knex.transaction(async (trx) => {
    const { rows: [database] } = await trx.raw('SELECT current_database() AS name');
    if (database.name !== 'cinema_test') {
      throw new Error('Chỉ được reset catalog trong CSDL cinema_test');
    }
    await trx.raw(`TRUNCATE TABLE ${tableIdentifiers} RESTART IDENTITY CASCADE`, catalogTables);
    await insertCatalog(trx, referenceTime);
  });
}
