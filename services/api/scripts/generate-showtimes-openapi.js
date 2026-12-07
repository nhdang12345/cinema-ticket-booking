import { readFile, writeFile } from 'node:fs/promises';
import { buildShowtimeOpenApi } from '../src/modules/showtimes/openapi.js';

const path = new URL('../../../docs/tv2/openapi-b5.json', import.meta.url);
const document = `${JSON.stringify(buildShowtimeOpenApi(), null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (await readFile(path, 'utf8') !== document) {
    throw new Error('OpenAPI B5 chưa khớp schema. Chạy npm run openapi:generate:b5 -w services/api');
  }
  console.log('OpenAPI B5 khớp schema Zod.');
} else {
  await writeFile(path, document);
  console.log('Đã sinh docs/tv2/openapi-b5.json');
}
