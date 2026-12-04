import { buildDemoCatalog } from '../src/demo-catalog.js';

export async function seed(knex) {
  await knex.transaction(async (trx) => {
    // Tuần tự hóa kiểm tra rỗng + nạp dữ liệu, kể cả khi có hai tiến trình khởi động.
    // Khóa bảng cũng tránh catalog bị ghi xen vào giữa hai bước này.
    await trx.raw(`
      LOCK TABLE cinemas, genres, movies, combos, rooms, movie_genres,
        price_rules, room_formats, seats, showtimes, showtime_prices
      IN SHARE ROW EXCLUSIVE MODE
    `);
    const { rows } = await trx.raw('SELECT clock_timestamp() AS now');
    const data = buildDemoCatalog(new Date(rows[0].now));
    for (const table of Object.keys(data)) {
      if (await trx(table).first(trx.raw('1 AS present'))) return;
    }
    for (const [table, records] of Object.entries(data)) {
      await trx(table).insert(records);
    }
  });
}
