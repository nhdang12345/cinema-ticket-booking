import { execSync } from 'node:child_process';

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

async function waitForApi() {
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      const res = await fetch(`${API_URL}/health/ready`);
      if (res.ok) return;
    } catch {
      // API chưa lên, thử lại
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`API không sẵn sàng tại ${API_URL}/health/ready`);
}

// seed:reset xóa catalog bằng CASCADE nên xóa luôn users (FK users.cinema_id -> cinemas).
// Tạo lại 5 tài khoản demo trong cinema_test để loginAs() dùng được.
async function seedDemoUsers() {
  try {
    process.loadEnvFile('.env');
  } catch {
    // CI hoặc biến đã có sẵn trong môi trường
  }
  const { default: knex } = await import('knex');
  const { default: knexConfig } = await import('../services/api/knexfile.js');
  const db = knex(knexConfig.test);
  try {
    await db.seed.run({ specific: '01_demo_users.js' });
  } finally {
    await db.destroy();
  }
}

export default async function globalSetup() {
  await waitForApi();
  if (process.env.E2E_SKIP_RESET) return;
  execSync('npm run seed:reset -w services/api', { stdio: 'inherit' });
  await seedDemoUsers();
  console.log('Đã tạo lại tài khoản demo trong cinema_test');
}