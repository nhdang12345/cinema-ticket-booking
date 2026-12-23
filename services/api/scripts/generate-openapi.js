import { writeFile } from 'node:fs/promises';
import { buildApiOpenApi } from '../src/openapi.js';

const output = new URL('../openapi.generated.json', import.meta.url);
await writeFile(output, `${JSON.stringify(buildApiOpenApi(), null, 2)}\n`, 'utf8');
console.log('Đã sinh services/api/openapi.generated.json');
