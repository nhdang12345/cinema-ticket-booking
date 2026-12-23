import { z } from 'zod';
import { API_BASE_PATH } from '../../api-path.js';
import * as s from './schemas.js';
import { scheduleFilterDescription } from '../showtimes/filters.js';

// Fragment B4 để TV3 ghép cùng B3 vào đặc tả chung ở D1.
export function buildCatalogOpenApi() {
  const jsonSchema = (schema) => {
    const { $schema, ...result } = z.toJSONSchema(schema, { io: 'input' });
    return result;
  };
  const paths = {};
  const errorRef = { $ref: '#/components/responses/ApiError' };
  function add(method, path, operationId, summary, { query = s.emptyQuery, body, dto, status = 200, admin = false }) {
    const parameters = [];
    if (path.includes('{id}')) parameters.push({
      name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id,
    });
    for (const [name, schema] of Object.entries(jsonSchema(query).properties)) {
      parameters.push({ name, in: 'query', required: false, schema });
    }
    const responses = {
      [status]: {
        description: status === 204 ? 'Đã xóa' : 'Thành công',
        headers: { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } },
        ...(dto ? { content: { 'application/json': { schema: jsonSchema(dto) } } } : {}),
      },
      400: errorRef, 404: errorRef, 500: errorRef,
    };
    if (admin) Object.assign(responses, { 401: errorRef, 403: errorRef });
    if (['post', 'patch', 'delete'].includes(method)) responses[409] = errorRef;
    if (body) responses[413] = errorRef;
    paths[path] ??= {};
    paths[path][method] = {
      operationId, summary, tags: ['Catalog'], parameters,
      ...(query === s.publicMovieQuery ? { description: scheduleFilterDescription
        + ' Khi có filter lịch, mọi điều kiện phải khớp cùng một suất on_sale tương lai của phim/phòng/rạp active.' } : {}),
      security: admin ? [{ bearerAuth: [] }] : [],
      ...(admin ? { 'x-roles': ['admin'] } : {}),
      'x-reject-unknown-query': true,
      ...(body ? { requestBody: {
        required: true, content: { 'application/json': { schema: jsonSchema(body) } },
      } } : {}),
      responses,
    };
  }
  add('get', '/genres', 'listGenres', 'Danh sách thể loại', { query: s.genreQuery, dto: s.listDto(s.genreDto) });
  add('get', '/movies', 'listMovies', 'Danh sách phim active; tìm tên, thể loại và lọc theo suất còn bán', {
    query: s.publicMovieQuery, dto: s.listDto(s.movieListDto),
  });
  add('get', '/movies/{id}', 'getMovie', 'Chi tiết phim active', { dto: s.detailDto(s.movieDto) });
  add('get', '/combos', 'listCombos', 'Danh sách combo active', { query: s.publicComboQuery, dto: s.listDto(s.comboDto) });

  const resources = [
    { path: 'genres', singular: 'Genre', plural: 'Genres', label: 'thể loại', query: s.genreQuery,
      create: s.genreCreate, patch: s.genrePatch, dto: s.genreDto },
    { path: 'movies', singular: 'Movie', plural: 'Movies', label: 'phim', query: s.adminMovieQuery,
      create: s.movieCreate, patch: s.moviePatch, dto: s.adminMovieDto },
    { path: 'price-rules', singular: 'PriceRule', plural: 'PriceRules', label: 'bảng giá', query: s.priceRuleQuery,
      create: s.priceRuleCreate, patch: s.priceRulePatch, dto: s.priceRuleDto },
    { path: 'combos', singular: 'Combo', plural: 'Combos', label: 'combo', query: s.adminComboQuery,
      create: s.comboCreate, patch: s.comboPatch, dto: s.adminComboDto },
  ];
  for (const resource of resources) {
    const path = `/admin/${resource.path}`;
    const detail = s.detailDto(resource.dto);
    add('get', path, `listAdmin${resource.plural}`, `Danh sách ${resource.label} quản trị`, {
      admin: true, query: resource.query, dto: s.listDto(resource.dto),
    });
    add('post', path, `create${resource.singular}`, `Tạo ${resource.label}`, {
      admin: true, body: resource.create, dto: detail, status: 201,
    });
    add('get', `${path}/{id}`, `getAdmin${resource.singular}`, `Chi tiết ${resource.label} quản trị`, {
      admin: true, dto: detail,
    });
    add('patch', `${path}/{id}`, `update${resource.singular}`, `Sửa ${resource.label}; giữ field bị bỏ qua`, {
      admin: true, body: resource.patch, dto: detail,
    });
    add('delete', `${path}/{id}`, `delete${resource.singular}`, `Xóa ${resource.label}; từ chối nếu còn tham chiếu`, {
      admin: true, status: 204,
    });
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'TV2 B4/B6 - Movies, genres, price rules and combos', version: '0.1.0',
      description: 'Đặc tả B4/B6 sinh từ Zod. Query lặp/field lạ bị từ chối, PATCH không rỗng. '
        + 'URL chỉ HTTP/HTTPS, genreIds duy nhất không phân biệt hoa/thường UUID. '
        + 'Public chỉ đọc phim/combo active. B6 lọc phim theo cùng một suất on_sale tương lai, ngày/giờ Việt Nam. '
        + 'Admin routes cần TV1 gắn req.auth đã xác minh; chưa có auth thì trả 401. '
        + 'Sửa/xóa giá catalog không thay snapshot showtime_prices. '
        + 'Xem docs/tv2/api.md cho ràng buộc lịch phim và hợp đồng helper booking.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Catalog', description: 'Phim, thể loại, bảng giá và combo' }],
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
