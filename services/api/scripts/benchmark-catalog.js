import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import knex from 'knex';
import knexConfig from '../knexfile.js';
import { createApp, logger } from '../src/app.js';
import { buildDemoCatalog } from '../src/demo-catalog.js';
import { createCatalogRouter } from '../src/modules/catalog/router.js';
import { createShowtimeRouter } from '../src/modules/showtimes/router.js';
import { createShowtimeService } from '../src/modules/showtimes/service.js';

const { values } = parseArgs({ options: {
  scale: { type: 'string', default: '1' },
  output: { type: 'string', default: 'coverage/b7/baseline.json' },
} });
const scale = Number(values.scale);
if (!/^(1|10|100)$/.test(values.scale) || process.env.NODE_ENV === 'production') {
  throw new Error('Use --scale 1, 10 or 100 in a non-production environment');
}

const referenceTime = new Date('2030-01-10T05:30:00Z');
const fixture = buildDemoCatalog(referenceTime);
const tables = Object.keys(fixture);
const recordIds = new Set(Object.values(fixture).flatMap((rows) => rows.map((row) => row.id)).filter(Boolean));
const schema = `tv2_b7_${randomUUID().replaceAll('-', '')}`;
const config = knexConfig.test;
const adminDb = knex({ ...config, compileSqlOnError: false, pool: { ...config.pool, min: 0, max: 1 } });
let db;
let server;
let created = false;
const warmups = 3;
const repetitions = 15;
const explainRepetitions = 5;

async function assertTestDatabase(connection) {
  const { rows } = await connection.raw('SELECT current_database() AS name');
  assert.equal(rows[0].name, 'cinema_test', 'Benchmark requires cinema_test');
  assert.match(schema, /^tv2_b7_[a-f0-9]{32}$/);
}

function scaledId(id, block) {
  const index = Number.parseInt(id.slice(-12), 16);
  assert.ok(index > 0 && index < 1000, 'B2 record IDs must fit within one scaling block');
  const suffix = (index + block * 1000).toString(16).padStart(12, '0');
  return id.slice(0, -12) + suffix;
}

async function insertFixture() {
  // Repeat independent copies of B2; preserve relationships, schedules and prices.
  await db.transaction(async (trx) => {
    for (const [table, rows] of Object.entries(fixture)) {
      for (let block = 0; block < scale; block++) {
        const copy = rows.map((row) => {
          const result = Object.fromEntries(Object.entries(row).map(([key, value]) => (
            [key, recordIds.has(value) ? scaledId(value, block) : value]
          )));
          if (table === 'genres' && block > 0) {
            result.name += ` ${block + 1}`;
          }
          return result;
        });
        for (let offset = 0; offset < copy.length; offset += 250) {
          await trx(table).insert(copy.slice(offset, offset + 250));
        }
      }
    }
  });
  for (const table of tables) {
    await db.raw('ANALYZE ??', [table]);
  }
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted.at(-1),
  };
}

async function explain(query) {
  assert.match(query.sql, /^select\b/i, 'Only captured SELECT queries can be explained');
  // Knex query events contain native PostgreSQL $n placeholders and bindings.
  const connection = await db.client.acquireConnection();
  try {
    const samples = [];
    for (let index = 0; index < explainRepetitions; index++) {
      const result = await connection.query({
        text: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`,
        values: query.bindings,
      });
      samples.push(result.rows[0]['QUERY PLAN'][0]);
    }
    samples.sort((a, b) => a['Execution Time'] - b['Execution Time']);
    return {
      sql: query.sql,
      bindings: query.bindings,
      executionMs: summarize(samples.map((sample) => sample['Execution Time'])),
      representativePlan: samples[Math.floor(samples.length / 2)],
    };
  }
  finally {
    await db.client.releaseConnection(connection);
  }
}

async function captureQueries(run) {
  const queries = [];
  const listener = ({ sql, bindings }) => queries.push({ sql, bindings: bindings ?? [] });
  db.on('query', listener);
  try {
    return { result: await run(), queries };
  }
  finally {
    db.off('query', listener);
  }
}

async function measure(name, kind, run) {
  for (let index = 0; index < warmups; index++) {
    await run();
  }
  const samples = [];
  for (let index = 0; index < repetitions; index++) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }

  const { queries } = await captureQueries(run);
  const plans = [];
  for (const query of queries) {
    if (/^select\b/i.test(query.sql)) {
      plans.push(await explain(query));
    }
  }
  return { name, kind, durationMs: summarize(samples), samplesMs: samples,
    queryCount: queries.length, plans };
}

try {
  await assertTestDatabase(adminDb);
  await adminDb.raw('CREATE SCHEMA ??', [schema]);
  created = true;
  db = knex({ ...config, compileSqlOnError: false, searchPath: [schema],
    pool: { ...config.pool, min: 0, max: 1 },
    migrations: { ...config.migrations, schemaName: schema } });
  await assertTestDatabase(db);
  assert.equal((await db.raw('SELECT current_schema() AS name')).rows[0].name, schema);
  await db.migrate.latest();
  await insertFixture();

  // Keep the request clock reproducible while retaining its DB round trip.
  const now = async () => (await db.raw('SELECT ?::timestamptz AS now', [referenceTime.toISOString()])).rows[0].now;
  logger.level = 'silent';
  const app = createApp({ routes: [
    ['/api', createCatalogRouter({ db, now })], ['/api', createShowtimeRouter({ db, now })],
  ] });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function readResponse(path) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, `Unexpected status for ${path}`);
    const body = await response.json();
    assert.ok(body.data, `Missing data envelope for ${path}`);
    if (body.pagination) {
      assert.ok(body.data.length > 0 && body.pagination.total > 0, `Empty workload for ${path}`);
    }
    return body;
  }
  const showtime = fixture.showtimes.find((row) => row.status === 'on_sale' && row.format === '2D');
  const room = fixture.rooms.find((row) => row.id === showtime.room_id);
  const date = new Date(new Date(showtime.starts_at).getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const schedule = `cinemaId=${room.cinema_id}&date=${date}&format=2D`;
  const endpoints = [
    '/api/movies?pageSize=20',
    `/api/movies?q=Phim&genreId=${fixture.genres[0].id}&pageSize=8`,
    `/api/movies?${schedule}&pageSize=20`,
    '/api/showtimes?pageSize=20',
    `/api/showtimes?${schedule}&pageSize=20`,
    `/api/showtimes?movieId=${showtime.movie_id}&pageSize=20`,
    `/api/showtimes/${showtime.id}/seat-map`,
    `/api/showtimes/${showtime.id}`,
  ];
  const cases = [];
  for (const path of endpoints) {
    cases.push(await measure(path, 'http', () => readResponse(path)));
  }

  const noNPlusOne = [];
  for (const path of ['/api/movies?format=2D', '/api/showtimes?format=2D']) {
    const small = await captureQueries(() => readResponse(`${path}&pageSize=1`));
    const large = await captureQueries(() => readResponse(`${path}&pageSize=100`));
    assert.ok(large.result.data.length > small.result.data.length, `Workload must grow for ${path}`);
    assert.equal(large.queries.length, small.queries.length, `Query count grew for ${path}`);
    noNPlusOne.push({ path, smallRows: small.result.data.length, largeRows: large.result.data.length,
      smallQueries: small.queries.length, largeQueries: large.queries.length });
  }

  const service = createShowtimeService(db, { now });
  cases.push(await measure('room overlap check (existing schedule)', 'service', async () => {
    // This conflict exits before INSERT; the service releases all locks by rollback.
    await assert.rejects(service.createShowtime({ roomId: room.id, movieId: showtime.movie_id,
      format: showtime.format, startsAt: showtime.starts_at }, { role: 'admin' }),
    (error) => error.status === 409 && error.code === 'SHOWTIME_OVERLAP');
  }));

  const { rows: settings } = await db.raw(`SELECT version() AS postgres,
    current_setting('statement_timeout') AS statement_timeout,
    current_setting('shared_buffers') AS shared_buffers,
    current_setting('effective_cache_size') AS effective_cache_size`);
  const indexes = await db('pg_catalog.pg_indexes').where({ schemaname: schema })
    .whereIn('tablename', tables).select('tablename', 'indexname', 'indexdef').orderBy('indexname');
  const migrations = await db('knex_migrations').select('name').orderBy('id');
  const fixtureRows = {};
  for (const [table, rows] of Object.entries(fixture)) {
    const [{ total }] = await db(table).count('* AS total');
    assert.equal(Number(total), rows.length * scale, `Unexpected fixture size for ${table}`);
    fixtureRows[table] = Number(total);
  }
  const sourceFiles = ['benchmark-catalog.js', '../src/demo-catalog.js', '../src/database-config.js',
    '../src/modules/catalog/service.js', '../src/modules/showtimes/service.js', '../src/modules/showtimes/filters.js'];
  const sourceSha256 = {};
  for (const file of sourceFiles) {
    sourceSha256[file] = createHash('sha256').update(await readFile(new URL(file, import.meta.url))).digest('hex');
  }
  const report = {
    measuredAt: new Date().toISOString(),
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    workingTreeDirty: execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '',
    environment: { node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model,
      memoryBytes: totalmem(), pool: { min: 0, max: 1 }, ...settings[0] },
    schema, referenceTime: referenceTime.toISOString(), scale, warmups, repetitions, explainRepetitions, sourceSha256,
    fixtureRows,
    migrations: migrations.map((row) => row.name), indexes, noNPlusOne, cases,
  };
  const output = resolve(values.output);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.table(cases.map((item) => ({ case: item.name, kind: item.kind, queries: item.queryCount,
    medianMs: item.durationMs.median.toFixed(2), p95Ms: item.durationMs.p95.toFixed(2) })));
  console.log(`Report: ${output}`);
}
finally {
  try {
    if (server) {
      await new Promise((done, reject) => server.close((error) => error ? reject(error) : done()));
    }
  }
  finally {
    try {
      if (db) {
        await db.destroy();
      }
    }
    finally {
      try {
        if (created) {
          await assertTestDatabase(adminDb);
          await adminDb.raw('DROP SCHEMA ?? CASCADE', [schema]);
        }
      }
      finally {
        await adminDb.destroy();
      }
    }
  }
}
