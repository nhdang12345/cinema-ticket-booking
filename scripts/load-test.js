// Đo tải API đọc nhiều nhất bằng autocannon (REQUIREMENTS 3.3).
//   npm run perf:load
//   npm run perf:load -- --connections 10,50 --duration 15 --url http://localhost:4000
// Chạy API kèm docker-compose.perf.yml, nếu không rate limit sẽ trả 429.
import { parseArgs } from 'node:util';
import autocannon from 'autocannon';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:4000' },
    connections: { type: 'string', default: '10,50' },
    duration: { type: 'string', default: '10' },
  },
});
const baseUrl = values.url.replace(/\/$/, '');
const duration = Number(values.duration);
const connectionLevels = values.connections.split(',').map(Number);
if (![duration, ...connectionLevels].every((n) => Number.isInteger(n) && n > 0)) {
  throw new Error('--duration và --connections phải là số nguyên dương, ví dụ --connections 10,50');
}

async function pickShowtime() {
  const res = await fetch(`${baseUrl}/api/showtimes?pageSize=1`);
  if (!res.ok) throw new Error(`GET /api/showtimes trả ${res.status}. Nếu là 429, chạy API kèm docker-compose.perf.yml`);
  const { data } = await res.json();
  if (data.length === 0) throw new Error('Không có suất đang mở bán. Hãy nạp dữ liệu mẫu trước');
  return data[0];
}

async function buildCases() {
  const { id, cinemaId } = await pickShowtime();
  const cases = [
    { name: 'Lịch chiếu', path: '/api/showtimes?pageSize=20', target: 200 },
    { name: 'Lịch chiếu theo rạp', path: `/api/showtimes?pageSize=20&cinemaId=${cinemaId}`, target: 200 },
  ];
  const seats = { name: 'Trạng thái ghế', path: `/api/showtimes/${id}/seat-availability`, target: 100 };
  // Suất chắc chắn tồn tại, nên 404 nghĩa là API chưa có route này (D5 chưa merge).
  const { status } = await fetch(baseUrl + seats.path);
  if (status === 404) console.log('Bỏ qua API trạng thái ghế: chưa có route seat-availability');
  else cases.push(seats);
  return cases;
}

const run = (path, connections, seconds) =>
  autocannon({ url: baseUrl + path, connections, duration: seconds });

const rows = [];
let failed = false;
for (const { name, path, target } of await buildCases()) {
  await run(path, 10, 2); // làm nóng, không tính vào kết quả
  for (const connections of connectionLevels) {
    console.log(`Đang đo: ${name}, ${connections} kết nối, ${duration} giây`);
    const { latency, requests, non2xx, errors } = await run(path, connections, duration);
    const badResponses = non2xx + errors;
    const ok = badResponses === 0 && latency.p97_5 < target;
    failed ||= !ok;
    rows.push([name, connections, Math.round(requests.average), latency.p50, latency.p97_5, latency.p99,
      badResponses, `< ${target} ms`, ok ? 'Đạt' : 'Không đạt']);
  }
}

const header = ['API', 'Kết nối', 'Request/giây', 'P50 (ms)', 'P97.5 (ms)', 'P99 (ms)', 'Lỗi', 'Mục tiêu P97.5', 'Kết quả'];
console.log(`\n${[header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')}\n`);
if (failed) {
  console.error('Có API không đạt mục tiêu hoặc trả lỗi. Nếu cột Lỗi lớn hơn 0, kiểm tra rate limit (429).');
  process.exitCode = 1;
}
