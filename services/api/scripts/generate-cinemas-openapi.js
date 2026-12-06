import { readFile, writeFile } from 'node:fs/promises';
import { buildCinemaOpenApi } from '../src/modules/cinemas/openapi.js';

const path = new URL('../../../docs/tv2/openapi-b3.json', import.meta.url);
const document = `${JSON.stringify(buildCinemaOpenApi(), null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (await readFile(path, 'utf8') !== document) {
    throw new Error('OpenAPI B3 chưa khớp schema. Chạy npm run openapi:generate:b3 -w services/api');
  }
  console.log('OpenAPI B3 khớp schema Zod.');
} else {
  await writeFile(path, document);
  console.log('Đã sinh docs/tv2/openapi-b3.json');
}
