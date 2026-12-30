import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { getDatabaseConfig } from './src/database-config.js';

// CLI local đọc .env ở gốc repo; biến do Docker/CI truyền sẵn được ưu tiên.
const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envPath)) loadEnvFile(envPath);

export default {
  // Chỉ kiểm tra URL của môi trường được dùng, không bắt CI phải có URL dev.
  get development() {
    return getDatabaseConfig('development');
  },
  get test() {
    return getDatabaseConfig('test');
  },
  get production() {
    return getDatabaseConfig('production');
  },
};
