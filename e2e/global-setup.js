import { execSync } from 'node:child_process';

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

async function waitForApi(retries = 30) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(`${API_URL}/health/ready`);
      if (res.ok) return;
    } catch {
      // API chưa lên, thử lại
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(
    `API ${API_URL} chưa sẵn sàng. Đã chạy "docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build --wait" chưa?`,
  );
}

export default async function globalSetup() {
  await waitForApi();

  // Đưa catalog trong cinema_test về dữ liệu mẫu ban đầu trước mỗi lần chạy.
  // Lệnh của TV2: chỉ chạy trên cinema_test, đọc DATABASE_URL_TEST trong .env.
  if (!process.env.E2E_SKIP_RESET) {
    execSync('npm run seed:reset -w services/api', { stdio: 'inherit' });
  }
}