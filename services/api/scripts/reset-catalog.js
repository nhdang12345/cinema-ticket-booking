import knex from 'knex';
import knexConfig from '../knexfile.js';
import { resetCatalog } from '../seeds/001_catalog_demo.js';

const reference = process.argv[2];
const referenceTime = reference === undefined ? undefined : new Date(reference);
if (reference !== undefined && (
  !/(Z|[+-]\d{2}:\d{2})$/.test(reference) || !Number.isFinite(referenceTime.getTime())
)) {
  throw new Error('Thời điểm seed phải theo ISO 8601 và có múi giờ');
}

const db = knex(knexConfig.test);
try {
  await resetCatalog(db, referenceTime);
  console.log('Đã reset catalog trong cinema_test');
} finally {
  await db.destroy();
}
