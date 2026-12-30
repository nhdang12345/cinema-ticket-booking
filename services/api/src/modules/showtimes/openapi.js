import { z } from 'zod';
import { API_BASE_PATH } from '../../api-path.js';
import * as s from './schemas.js';
import { scheduleFilterDescription } from './filters.js';

const jsonSchema = (schema) => z.toJSONSchema(schema, { io: 'input' });

export function buildShowtimeOpenApi() {
  const paths = {};
  const error = { $ref: '#/components/responses/ApiError' };
  function add(method, path, operationId, summary, { query = s.emptyQuery, body, dto, status = 200, admin = false } = {}) {
    const parameters = [{ name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id }]
      .filter(() => path.includes('{id}'));
    for (const [name, schema] of Object.entries(jsonSchema(query).properties)) {
      parameters.push({ name, in: 'query', required: false, schema });
    }
    const responses = {
      [status]: {
        description: status === 204 ? 'Đã xóa' : 'Thành công',
        headers: { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } },
        ...(dto ? { content: { 'application/json': { schema: jsonSchema(dto) } } } : {}),
      },
      400: error, 404: error, 500: error,
      ...(admin ? { 401: error, 403: error } : {}),
      ...(['post', 'patch', 'delete'].includes(method) ? { 409: error } : {}),
      ...(body ? { 413: error } : {}),
    };
    paths[path] ??= {};
    paths[path][method] = {
      operationId, summary, tags: ['Showtimes'], parameters,
      ...([s.publicQuery, s.adminQuery].includes(query) ? { description: scheduleFilterDescription } : {}),
      security: admin ? [{ bearerAuth: [] }] : [],
      ...(admin ? { 'x-roles': ['admin', 'manager'] } : {}),
      'x-reject-unknown-query': true,
      ...(body ? { requestBody: {
        required: true, content: { 'application/json': { schema: jsonSchema(body) } },
      } } : {}),
      responses,
    };
  }
  add('get', '/showtimes', 'listShowtimes', 'Danh sách suất on_sale chưa tới giờ, phim/phòng/rạp active', {
    query: s.publicQuery, dto: s.listDto,
  });
  add('get', '/showtimes/{id}', 'getShowtime', 'Chi tiết suất công khai; ẩn draft và tài nguyên inactive', {
    dto: s.detailDto(s.showtimeDetailDto),
  });
  add('get', '/showtimes/{id}/seat-map', 'getShowtimeSeatMap', 'Sơ đồ tĩnh; trạng thái giữ/đặt ghế do TV3 cung cấp', {
    dto: s.detailDto(s.seatMapDto),
  });
  add('get', '/admin/showtimes', 'listAdminShowtimes', 'Danh sách suất theo quyền rạp; lọc phim/ngày/định dạng/khung giờ', {
    admin: true, query: s.adminQuery, dto: s.listDto,
  });
  add('post', '/admin/showtimes', 'createShowtime', 'Tạo draft; kiểm tra trùng phòng và 15 phút dọn phòng', {
    admin: true, body: s.showtimeCreate, dto: s.detailDto(s.showtimeDetailDto), status: 201,
  });
  add('get', '/admin/showtimes/{id}', 'getAdminShowtime', 'Chi tiết suất thuộc phạm vi rạp', {
    admin: true, dto: s.detailDto(s.showtimeDetailDto),
  });
  add('patch', '/admin/showtimes/{id}', 'updateShowtime', 'Chỉ sửa draft; kiểm tra phòng cũ và mới', {
    admin: true, body: s.showtimePatch, dto: s.detailDto(s.showtimeDetailDto),
  });
  add('delete', '/admin/showtimes/{id}', 'deleteShowtime', 'Chỉ xóa draft; từ chối khi có FK phụ thuộc', {
    admin: true, status: 204,
  });
  add('patch', '/admin/showtimes/{id}/status', 'changeShowtimeStatus', 'Chuyển một bước đúng giờ; mở bán chốt giá một lần', {
    admin: true, body: s.statusPatch, dto: s.detailDto(s.showtimeDetailDto),
  });
  return {
    openapi: '3.1.0',
    info: {
      title: 'TV2 B5/B6 - Showtime scheduling and search', version: '0.1.0',
      description: 'Đặc tả B5/B6 sinh từ Zod. Admin/manager đúng rạp; cần TV1 gắn req.auth đã xác minh. '
        + 'Một suất chiếm phòng tới endsAt + 15 phút. Chỉ sửa/xóa draft. Mở bán cần tài nguyên active, '
        + 'giờ tương lai, phòng có ghế và đủ giá cho các loại ghế trong phòng. Chốt giá cùng transaction. '
        + 'Gửi lại trạng thái hiện tại trả 200, không chốt lại giá. Chuyển started/completed phải tới giờ. '
        + 'Job chạy lúc khởi động và mỗi 30 giây. B6 có GET /showtimes và filter lịch theo ngày/giờ Việt Nam; '
        + 'danh sách public chỉ lấy on_sale chưa tới giờ với tài nguyên active. '
        + 'Mã 409: SHOWTIME_OVERLAP, RESOURCE_IN_USE, INVALID_SHOWTIME_TRANSITION, PRICE_RULE_MISSING, SEAT_MAP_EMPTY.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Showtimes', description: 'Lập lịch, mở bán và vòng đời suất chiếu' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      responses: { ApiError: {
        description: 'Lỗi theo envelope chung; không lộ thông tin CSDL hoặc stack trace.',
        content: { 'application/json': { schema: jsonSchema(z.strictObject({
          error: z.strictObject({ code: z.string(), message: z.string() }),
        })) } },
      } },
    },
  };
}
