import knex from 'knex';
import knexConfig from '../knexfile.js';
import { seedBookingDemo } from '../src/booking-demo.js';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--test')) {
  throw new Error('Tham số được hỗ trợ: --test');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Dữ liệu đặt vé mẫu chỉ dành cho môi trường local');
}

const environment = args.length ? 'test' : 'development';
const config = knexConfig[environment];
const target = new URL(config.connection.connectionString);
const database = environment === 'test' ? 'cinema_test' : 'cinema_core';
if (!['localhost', '127.0.0.1', '[::1]', 'db'].includes(target.hostname) || target.pathname !== `/${database}`) {
  throw new Error(`Seed đặt vé phải trỏ tới ${database} trên PostgreSQL local`);
}

const db = knex(config);
try {
  const info = await seedBookingDemo(db);
  const removed = info.legacyRemoved;
  console.log(`Đã dọn bộ B2: ${removed.movies} phim, ${removed.cinemas} rạp, ${removed.showtimes} suất, ${removed.combos} combo.`);
  console.log(`Catalog mẫu trong ${database}: ${info.movies} phim, ${info.provinces} tỉnh/thành, ${info.cinemas} rạp, ${info.rooms} phòng, ${info.seats} đơn vị ghế, ${info.combos} combo.`);
  console.log(`Đã thêm ${info.showtimesInserted} suất cho khoảng ${info.from} đến ${info.through} (giờ Việt Nam).`);
}
finally {
  await db.destroy();
}
