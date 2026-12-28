import { readFile, writeFile } from 'node:fs/promises';
import { API_BASE_PATH } from '../src/api-path.js';

async function readJson(url) {
  return JSON.parse(await readFile(url, 'utf8'));
}

const [a5, a8] = await Promise.all([
  readJson(new URL('../../../docs/tv1/openapi-auth-a5.json', import.meta.url)),
  readJson(new URL('../../../docs/tv1/openapi-auth-a8.json', import.meta.url)),
]);

const operationIds = {
  'post /auth/register': 'registerAccount',
  'post /auth/logout-all': 'logoutAllSessions',
  'post /auth/change-password': 'changeAccountPassword',
  'patch /admin/users/{userId}/lock': 'lockAdminUser',
};

const paths = {};

for (const spec of [a5, a8]) {
  for (const [sourcePath, operations] of Object.entries(spec.paths)) {
    if (!sourcePath.startsWith(`${API_BASE_PATH}/`)) {
      throw new Error(`Auth OpenAPI path thiếu tiền tố ${API_BASE_PATH}: ${sourcePath}`);
    }

    const path = sourcePath.slice(API_BASE_PATH.length);
    const target = paths[path] ??= {};

    for (const [method, operation] of Object.entries(operations)) {
      if (Object.hasOwn(target, method)) {
        throw new Error(`Trùng Auth OpenAPI operation: ${method.toUpperCase()} ${path}`);
      }

      const operationId = operation.operationId ?? operationIds[`${method} ${path}`];
      if (!operationId) {
        throw new Error(`Thiếu operationId: ${method.toUpperCase()} ${path}`);
      }

      target[method] = {
        ...operation,
        operationId,
        tags: [path.startsWith('/admin/') ? 'Admin Users' : 'Auth'],
        security: operation.security ?? spec.security ?? [],
      };
    }
  }
}

const fragment = {
  tags: [
    { name: 'Auth', description: 'Đăng ký, mật khẩu và phiên đăng nhập' },
    { name: 'Admin Users', description: 'Quản lý tài khoản và quyền truy cập' },
  ],
  paths,
  components: {
    parameters: { ...a5.components.parameters, ...a8.components.parameters },
    responses: { ...a5.components.responses, ...a8.components.responses },
    schemas: { ...a5.components.schemas, ...a8.components.schemas },
  },
};

const output = new URL('../src/modules/auth/openapi-auth.generated.json', import.meta.url);
await writeFile(output, `${JSON.stringify(fragment, null, 2)}\n`, 'utf8');
console.log('Đã sinh services/api/src/modules/auth/openapi-auth.generated.json');
