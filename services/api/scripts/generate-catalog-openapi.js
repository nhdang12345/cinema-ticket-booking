import { readFile, writeFile } from 'node:fs/promises';
import { buildCatalogOpenApi } from '../src/modules/catalog/openapi.js';

const path = new URL('../../../docs/tv2/openapi-b4.json', import.meta.url);
const document = `${JSON.stringify(buildCatalogOpenApi(), null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (await readFile(path, 'utf8') !== document) {
    throw new Error('OpenAPI B4 chưa khớp schema. Chạy npm run openapi:generate:b4 -w services/api');
  }
  console.log('OpenAPI B4 khớp schema Zod.');
} else {
  await writeFile(path, document);
  console.log('Đã sinh docs/tv2/openapi-b4.json');
}
