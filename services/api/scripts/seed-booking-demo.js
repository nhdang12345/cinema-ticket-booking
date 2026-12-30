import { createInterface } from 'node:readline/promises';
import knex from 'knex';
import knexConfig from '../knexfile.js';
import { seedBookingDemo } from '../src/booking-demo.js';
import { renderDatabaseConfig } from '../src/booking-demo-target.js';

const CERT_ERRORS = ['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'];
const args = process.argv.slice(2);
const mode = args.join(' ');
if (!['', '--test', '--render', '--render --skip-cert-check'].includes(mode)) {
  throw new Error('Tham số được hỗ trợ: --test, --render, --render --skip-cert-check');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Chạy lệnh này từ máy cá nhân, không chạy trong service production');
}

function localTarget() {
  const environment = mode === '--test' ? 'test' : 'development';
  const config = knexConfig[environment];
  const target = new URL(config.connection.connectionString);
  const database = environment === 'test' ? 'cinema_test' : 'cinema_core';
  if (!['localhost', '127.0.0.1', '[::1]', 'db'].includes(target.hostname) || target.pathname !== `/${database}`) {
    throw new Error(`Seed đặt vé phải trỏ tới ${database} trên PostgreSQL local`);
  }
  return { config, database };
}

async function renderTarget() {
  const target = renderDatabaseConfig(process.env.RENDER_DATABASE_URL, { skipCertCheck: args.includes('--skip-cert-check') });
  console.log(`Sắp nạp dữ liệu demo vào CSDL "${target.database}" trên Render (${target.host}).`);
  console.log('Phim, rạp mẫu cũ sẽ bị xóa hoặc ẩn. Tài khoản và đơn đặt vé được giữ nguyên.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question('Gõ "yes" rồi Enter để tiếp tục: ');
  prompt.close();
  return answer.trim().toLowerCase() === 'yes' ? target : null;
}

const target = args.includes('--render') ? await renderTarget() : localTarget();
if (!target) {
  console.log('Đã dừng, chưa thay đổi gì.');
} else {
  const db = knex(target.config);
  try {
    const info = await seedBookingDemo(db);
    const { legacyRemoved: removed, legacyHidden: hidden } = info;
    console.log(`Đã dọn bộ B2: ${removed.movies} phim, ${removed.cinemas} rạp, ${removed.showtimes} suất, ${removed.combos} combo.`);
    if (hidden.movies || hidden.cinemas || hidden.rooms || hidden.combos) {
      console.log(`Đã ẩn vì còn suất hoặc đơn dùng tới: ${hidden.movies} phim, ${hidden.cinemas} rạp, ${hidden.rooms} phòng, ${hidden.combos} combo.`);
    }
    console.log(`Catalog mẫu trong ${target.database}: ${info.movies} phim, ${info.provinces} tỉnh/thành, ${info.cinemas} rạp, ${info.rooms} phòng, ${info.seats} đơn vị ghế, ${info.combos} combo.`);
    console.log(`Đã thêm ${info.showtimesInserted} suất cho khoảng ${info.from} đến ${info.through} (giờ Việt Nam).`);
  } catch (error) {
    if (!CERT_ERRORS.includes(error.code)) throw error;
    console.error(`Không xác minh được chứng chỉ TLS của Render (${error.code}). Chưa thay đổi gì. Xem docs/tv2/runbook.md.`);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
