import { z } from 'zod';
import { API_BASE_PATH } from '../../api-path.js';
import * as s from './schemas.js';

// Fragment độc lập để TV3 ghép vào generator OpenAPI chung ở D1.
export function buildCinemaOpenApi() {
  const jsonSchema = (schema) => {
    const { $schema, ...result } = z.toJSONSchema(schema, { io: 'input' });
    return result;
  };
  const paths = {};
  const error = {
    description: 'Lỗi theo envelope chung; không lộ thông tin CSDL hoặc stack trace.',
    content: { 'application/json': { schema: {
      type: 'object', required: ['error'], additionalProperties: false,
      properties: { error: {
        type: 'object', required: ['code', 'message'], additionalProperties: false,
        properties: { code: { type: 'string' }, message: { type: 'string' } },
      } },
    } } },
  };
  function add(method, path, operationId, summary, { query, body, dto, status = 200, roles = [] }) {
    const parameters = [];
    if (path.includes('{id}')) parameters.push({
      name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id,
    });
    if (query) {
      for (const [name, schema] of Object.entries(jsonSchema(query).properties)) {
        parameters.push({ name, in: 'query', required: false, schema });
      }
    }
    const responses = {
      [status]: {
        description: status === 204 ? 'Đã xóa' : 'Thành công',
        headers: { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } },
        ...(dto ? { content: { 'application/json': { schema: jsonSchema(dto) } } } : {}),
      },
      400: { $ref: '#/components/responses/ApiError' },
      404: { $ref: '#/components/responses/ApiError' },
      500: { $ref: '#/components/responses/ApiError' },
    };
    if (roles.length) {
      responses[401] = { $ref: '#/components/responses/ApiError' };
      responses[403] = { $ref: '#/components/responses/ApiError' };
    }
    if (['post', 'patch', 'put', 'delete'].includes(method)) {
      responses[409] = { $ref: '#/components/responses/ApiError' };
    }
    if (body) responses[413] = { $ref: '#/components/responses/ApiError' };
    paths[path] ??= {};
    paths[path][method] = {
      operationId, summary, tags: ['Cinemas'],
      security: roles.length ? [{ bearerAuth: [] }] : [],
      ...(roles.length ? { 'x-roles': roles } : {}),
      parameters,
      ...(query ? { 'x-reject-unknown-query': true } : {}),
      ...(body ? { requestBody: {
        required: true, content: { 'application/json': { schema: jsonSchema(body) } },
      } } : {}),
      responses,
    };
  }
  const admin = ['admin'];
  const readers = ['admin', 'manager'];
  add('get', '/cinemas', 'listCinemas', 'Danh sách rạp active', {
    query: s.publicCinemaQuery, dto: s.listDto(s.cinemaDto),
  });
  add('get', '/cinemas/{id}', 'getCinema', 'Chi tiết rạp active', { dto: s.detailDto(s.cinemaDto) });
  add('get', '/admin/cinemas', 'listAdminCinemas', 'Danh sách rạp quản trị', {
    query: s.adminCinemaQuery, dto: s.listDto(s.adminCinemaDto), roles: admin,
  });
  add('post', '/admin/cinemas', 'createCinema', 'Tạo rạp', {
    body: s.cinemaCreate, dto: s.detailDto(s.adminCinemaDto), status: 201, roles: admin,
  });
  add('get', '/admin/cinemas/{id}', 'getAdminCinema', 'Chi tiết rạp quản trị', {
    dto: s.detailDto(s.adminCinemaDto), roles: admin,
  });
  add('patch', '/admin/cinemas/{id}', 'updateCinema', 'Sửa rạp; chặn tắt khi có suất on_sale/started', {
    body: s.cinemaPatch, dto: s.detailDto(s.adminCinemaDto), roles: admin,
  });
  add('delete', '/admin/cinemas/{id}', 'deleteCinema', 'Xóa rạp chưa có tham chiếu', { status: 204, roles: admin });
  add('get', '/admin/rooms', 'listRooms', 'Danh sách phòng; manager chỉ thấy rạp được gán', {
    query: s.roomQuery, dto: s.listDto(s.roomDto), roles: readers,
  });
  add('post', '/admin/rooms', 'createRoom', 'Tạo phòng và formats', {
    body: s.roomCreate, dto: s.detailDto(s.roomDto), status: 201, roles: admin,
  });
  add('get', '/admin/rooms/{id}', 'getRoom', 'Chi tiết phòng; ngoài phạm vi manager trả 404', {
    dto: s.detailDto(s.roomDto), roles: readers,
  });
  add('patch', '/admin/rooms/{id}', 'updateRoom', 'Sửa phòng; giữ formats đã có suất tham chiếu', {
    body: s.roomPatch, dto: s.detailDto(s.roomDto), roles: admin,
  });
  add('delete', '/admin/rooms/{id}', 'deleteRoom', 'Xóa phòng và ghế con khi chưa có tham chiếu', {
    status: 204, roles: admin,
  });
  add('get', '/admin/rooms/{id}/seat-map', 'getRoomSeatMap', 'Sơ đồ ghế tĩnh; capacity suy từ seatType', {
    dto: s.detailDto(s.seatMapDto), roles: admin,
  });
  add('put', '/admin/rooms/{id}/seat-map', 'replaceRoomSeatMap', 'Thay sơ đồ; khóa khi phòng từng mở bán', {
    body: s.seatMapInput, dto: s.detailDto(s.seatMapDto), roles: admin,
  });
  return {
    openapi: '3.1.0',
    info: {
      title: 'TV2 B3 - Cinemas, rooms and seat maps', version: '0.1.0',
      description: 'Đặc tả B3 sinh từ Zod. Query lặp/field lạ bị từ chối. PATCH cần ít nhất một field. '
        + 'Formats, nhãn và vị trí ghế phải duy nhất; tối đa 500 đơn vị ghế. '
        + 'Admin routes cần middleware TV1 gắn req.auth đã xác minh; hiện server từ chối nếu thiếu auth. '
        + 'Xem docs/tv2/api.md cho đầy đủ mã lỗi và quy tắc nghiệp vụ.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Cinemas', description: 'Rạp, phòng chiếu và sơ đồ ghế tĩnh' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      responses: { ApiError: error },
    },
  };
}
