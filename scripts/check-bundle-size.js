// Chặn bundle tải ban đầu của trang chủ vượt 250 kB gzip (REQUIREMENTS 3.3).
// Chạy sau khi build:  npm run build -w apps/web && npm run bundle:check
import { appendFileSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 250;
const dist = new URL('../apps/web/dist/', import.meta.url);
const assets = new URL('assets/', dist);

let html;
try {
  html = readFileSync(new URL('index.html', dist), 'utf8');
} catch {
  throw new Error('Chưa có apps/web/dist. Chạy npm run build -w apps/web trước');
}

const homePage = readdirSync(assets).find((file) => /^HomePage-.*\.js$/.test(file));
if (!homePage) throw new Error('Không tìm thấy chunk HomePage-*.js. Nếu đã đổi tên trang chủ, sửa lại script này');

// index.html khai báo script, modulepreload và CSS; trang chủ là chunk lazy được tải ngay sau đó.
const queue = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.(?:js|css))"/g)].map((match) => match[1]);
queue.push(homePage);

const sizes = new Map();
while (queue.length > 0) {
  const file = queue.pop();
  if (sizes.has(file)) continue;
  const content = readFileSync(new URL(file, assets));
  sizes.set(file, gzipSync(content).length / 1000);
  if (!file.endsWith('.js')) continue;
  // Chỉ theo import tĩnh. import("./x.js") là chunk lazy, không tải lúc đầu.
  for (const match of content.toString('utf8').matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) {
    queue.push(match[1]);
  }
}

const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
const ok = total <= LIMIT_KB;
const table = [
  '| File tải ban đầu | gzip (kB) |',
  '| --- | ---: |',
  ...[...sizes].sort((a, b) => b[1] - a[1]).map(([file, size]) => `| ${file} | ${size.toFixed(2)} |`),
  `| **Tổng (giới hạn ${LIMIT_KB})** | **${total.toFixed(2)}** |`,
].join('\n');

console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bundle trang chủ: ${ok ? 'đạt' : 'vượt giới hạn'}\n\n${table}\n`);
}
if (!ok) {
  console.error(`\nBundle tải ban đầu vượt ${LIMIT_KB} kB. Kiểm tra trang mới có dùng lazy trong router.jsx không,`
    + ' và layout hoặc main.jsx có import trực tiếp thư viện nặng (ví dụ recharts) không.');
  process.exitCode = 1;
}
