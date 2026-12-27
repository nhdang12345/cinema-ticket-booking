import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createReportRouter } from '../src/modules/reports/router.js';
import { buildApiOpenApi } from '../src/openapi.js';
import { AppError } from '../src/utils/errors.js';

const PATHS = ['summary', 'revenue-by-day', 'top-movies', 'by-cinema'].map((name) => `/api/admin/reports/${name}`);
const RANGE = 'from=2030-01-01&to=2030-01-07';
const cinemaId = randomUUID();

// db là hàm giả: mọi request ở đây phải bị chặn trước khi chạm CSDL.
function setup(identity) {
  const db = { raw: vi.fn() };
  const app = createApp({ routes: [
    ['/api/admin', (req, res, next) => {
      if (!identity) return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu token xác thực'));
      req.auth = { userId: randomUUID(), cinemaId: null, ...identity };
      next();
    }],
    ['/api', createReportRouter({ db })],
  ] });
  return { app, db };
}

describe('E4 phân quyền', () => {
  it.each(PATHS)('%s chỉ cho admin và manager đã gán rạp', async (path) => {
    for (const [identity, status] of [
      [null, 401], [{ role: 'customer' }, 403], [{ role: 'staff', cinemaId }, 403], [{ role: 'manager' }, 403],
    ]) {
      const { app, db } = setup(identity);
      await request(app).get(`${path}?${RANGE}`).expect(status);
      expect(db.raw).not.toHaveBeenCalled();
    }
  });

  it.each(PATHS)('%s trả 404 khi manager hỏi rạp khác', async (path) => {
    const { app, db } = setup({ role: 'manager', cinemaId });
    await request(app).get(`${path}?${RANGE}&cinemaId=${randomUUID()}`).expect('Cache-Control', 'no-store').expect(404);
    expect(db.raw).not.toHaveBeenCalled();
  });
});

describe('E4 kiểm tra query', () => {
  it.each([
    '', 'from=2030-01-01', 'to=2030-01-07', 'from=2030-02-30&to=2030-03-01', 'from=01/01/2030&to=2030-01-07',
    'from=2030-01-08&to=2030-01-07', 'from=2029-01-01&to=2030-01-07', 'from=0001-01-01&to=0001-01-02',
    `${RANGE}&cinemaId=bad`, `${RANGE}&status=confirmed`, `${RANGE}&from=2030-01-02`,
  ])('từ chối "%s"', async (query) => {
    for (const path of PATHS) {
      const { app, db } = setup({ role: 'admin' });
      const res = await request(app).get(`${path}?${query}`).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(db.raw).not.toHaveBeenCalled();
    }
  });

  it('limit chỉ có ở danh sách và nằm trong 1–100', async () => {
    const { app, db } = setup({ role: 'admin' });
    await request(app).get(`${PATHS[0]}?${RANGE}&limit=5`).expect(400);
    for (const path of PATHS.slice(2)) {
      for (const limit of ['0', '101', '1.5', 'abc']) await request(app).get(`${path}?${RANGE}&limit=${limit}`).expect(400);
    }
    expect(db.raw).not.toHaveBeenCalled();
  });
});

describe('E4 OpenAPI', () => {
  it('có đủ bốn báo cáo, đúng vai trò và tham số bắt buộc', () => {
    const { paths } = buildApiOpenApi();
    for (const path of PATHS) {
      const operation = paths[path.replace('/api', '')].get;
      expect(operation['x-roles']).toEqual(['admin', 'manager']);
      expect(operation.parameters.filter(({ required }) => required).map(({ name }) => name)).toEqual(['from', 'to']);
    }
  });
});
