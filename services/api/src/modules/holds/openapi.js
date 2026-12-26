import { z } from 'zod';
import { API_BASE_PATH } from '../../api-path.js';
import * as s from './schemas.js';

const jsonSchema = (schema) => z.toJSONSchema(schema, { io: 'input' });

const errorSchema = jsonSchema(z.strictObject({
  error: z.strictObject({
    code: z.string(), message: z.string(),
    details: z.array(z.strictObject({ location: z.string(), field: z.string(), message: z.string() })).optional(),
  }),
}));

const showtimeId = '3f0a6c1e-6d0b-4c55-9b1a-2f6f0c7a1d01';
const holdId = '8c5d2b7a-1e34-4f8a-a6c9-5b0e7d3f2a02';
const seatIds = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];
const holdToken = 'EXAMPLE_hold_token_'.padEnd(43, '0');

const requestId = { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } };
const headers = {
  ...requestId,
  'Cache-Control': { schema: { type: 'string', const: 'no-store' }, description: 'Không lưu cache' },
};

const errorMessages = {
  VALIDATION_ERROR: 'Dữ liệu đầu vào không hợp lệ',
  INVALID_JSON: 'JSON không hợp lệ',
  UNAUTHORIZED: 'Thiếu hoặc sai thông tin xác thực',
  FORBIDDEN: 'Chỉ khách hàng được giữ ghế',
  NOT_FOUND: 'Không tìm thấy tài nguyên',
  SEAT_UNAVAILABLE: 'Ghế vừa được giữ hoặc đặt',
  SHOWTIME_NOT_BOOKABLE: 'Suất chiếu không còn nhận đặt vé',
  PRICE_RULE_MISSING: 'Suất chiếu thiếu giá ghế',
  IDEMPOTENCY_CONFLICT: 'Idempotency-Key đã dùng cho yêu cầu khác',
  INVALID_HOLD_STATE: 'Lượt giữ ghế đã chuyển thành đơn',
  PAYLOAD_TOO_LARGE: 'Dữ liệu gửi lên vượt quá giới hạn cho phép',
  ORPHAN_SEAT: 'Lựa chọn để lại một ghế trống lẻ, vui lòng chọn lại',
  RATE_LIMITED: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  INTERNAL_ERROR: 'Đã có lỗi xảy ra',
};

const errorResponse = (description, codes, responseHeaders = headers) => ({
  description: `${codes.join(', ')}: ${description}`,
  headers: responseHeaders,
  content: { 'application/json': {
    schema: errorSchema,
    examples: Object.fromEntries(codes.map((code) => [
      code, { value: { error: { code, message: errorMessages[code] } } },
    ])),
  } },
});

const json = (schema, example) => ({ 'application/json': { schema: jsonSchema(schema), example } });
const idParam = (example) => ({
  name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id, example,
});
const optionalAuth = [{}, { bearerAuth: [] }];
const internalError = errorResponse('Lỗi máy chủ', ['INTERNAL_ERROR']);
// Hạn mức chung và lỗi đọc body xảy ra trước khi route đặt Cache-Control.
const globalLimit = errorResponse('Vượt hạn mức request chung', ['RATE_LIMITED'], requestId);

export function buildHoldOpenApi() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'TV3 D5 - Seat holds', version: '0.1.0',
      description: 'Đặc tả giữ ghế sinh từ Zod. Thời hạn, số ghế, hạn mức và quy tắc ghế lẻ là đề xuất, nhóm chưa chốt.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Seat holds', description: 'Trạng thái ghế và giữ ghế tạm thời theo suất chiếu' }],
    paths: {
      '/showtimes/{id}/seat-availability': {
        get: {
          operationId: 'getSeatAvailability',
          summary: 'Trạng thái từng ghế của suất, cùng thứ tự với seat-map',
          description: 'Ghế held đang được giữ, booked đã bán. Lượt giữ hết hạn được tính là available ngay.',
          tags: ['Seat holds'],
          parameters: [idParam(showtimeId)],
          security: [],
          'x-reject-unknown-query': true,
          responses: {
            200: {
              description: 'Thành công', headers,
              content: json(s.detailDto(s.availabilityDto), { data: {
                showtimeId, asOf: '2027-01-10T12:00:00.000Z',
                seats: ['available', 'held', 'booked'].map((status, index) => ({ seatId: seatIds[index], status })),
              } }),
            },
            400: errorResponse('ID sai định dạng hoặc có query lạ', ['VALIDATION_ERROR']),
            404: errorResponse('Suất không tồn tại, còn draft hoặc tài nguyên inactive', ['NOT_FOUND']),
            429: globalLimit,
            500: internalError,
          },
        },
      },
      '/showtimes/{id}/holds': {
        post: {
          operationId: 'createSeatHold',
          summary: 'Giữ tạm một nhóm ghế; khách vãng lai hoặc khách hàng đăng nhập',
          description: 'Giữ được tất cả ghế hoặc không ghế nào. Gửi lại cùng Idempotency-Key, cùng suất và cùng nhóm ghế '
            + '(thứ tự bất kỳ) nhận lại kết quả đầu tiên, kể cả khi lượt giữ đã hết hạn hoặc đã nhả. '
            + 'Có Authorization thì JWT phải hợp lệ và role là customer.',
          tags: ['Seat holds'],
          parameters: [idParam(showtimeId), {
            name: 'Idempotency-Key', in: 'header', required: true, schema: jsonSchema(s.idempotencyKey),
            description: 'UUID do client tạo cho mỗi lần chọn ghế; dùng lại khi gửi lại cùng yêu cầu.',
            example: 'd1b7f3c4-92ae-4d06-8f5b-7a1c3e9b4d03',
          }],
          security: optionalAuth,
          'x-reject-unknown-query': true,
          requestBody: { required: true, content: json(s.holdCreate, { seatIds: seatIds.slice(0, 2) }) },
          responses: {
            201: {
              description: 'Đã giữ ghế, hoặc kết quả đầu tiên của cùng Idempotency-Key', headers,
              content: json(s.detailDto(s.holdDto), { data: {
                holdId, holdToken, showtimeId, seatIds: seatIds.slice(0, 2), expiresAt: '2027-01-10T12:10:00.000Z',
              } }),
            },
            400: errorResponse('Sai ID, query, body, JSON hoặc thiếu/sai Idempotency-Key', ['VALIDATION_ERROR', 'INVALID_JSON']),
            401: errorResponse('JWT không hợp lệ, tài khoản không còn tồn tại hoặc bị khóa', ['UNAUTHORIZED']),
            403: errorResponse('Role khác customer', ['FORBIDDEN']),
            404: errorResponse('Không có suất, hoặc có ghế không thuộc phòng của suất', ['NOT_FOUND']),
            409: errorResponse('Ghế đã bị giữ/đặt, suất không nhận đặt vé, thiếu giá hoặc key đã dùng cho yêu cầu khác', [
              'SEAT_UNAVAILABLE', 'SHOWTIME_NOT_BOOKABLE', 'PRICE_RULE_MISSING', 'IDEMPOTENCY_CONFLICT',
            ]),
            413: errorResponse('Body quá lớn', ['PAYLOAD_TOO_LARGE'], requestId),
            422: errorResponse('Lựa chọn để lại đúng một ghế trống lẻ', ['ORPHAN_SEAT']),
            429: errorResponse('Gửi quá nhiều request hoặc đang có quá nhiều lượt giữ còn hạn', ['RATE_LIMITED']),
            500: internalError,
          },
        },
      },
      '/holds/{id}': {
        delete: {
          operationId: 'releaseSeatHold',
          summary: 'Nhả ghế; gọi lại vẫn trả 204',
          description: 'Lượt giữ của khách vãng lai chỉ cần X-Hold-Token. '
            + 'Lượt giữ của người đăng nhập cần cả token và JWT của đúng người đó.',
          tags: ['Seat holds'],
          parameters: [idParam(holdId), {
            name: 'X-Hold-Token', in: 'header', required: true, schema: jsonSchema(s.holdToken),
            description: 'holdToken nhận được khi giữ ghế. Không đưa vào URL hoặc log.',
            example: holdToken,
          }],
          security: optionalAuth,
          'x-reject-unknown-query': true,
          responses: {
            204: { description: 'Đã nhả, đã nhả từ trước hoặc đã hết hạn', headers },
            400: errorResponse('ID sai định dạng hoặc có query lạ', ['VALIDATION_ERROR']),
            401: errorResponse('Thiếu/sai định dạng X-Hold-Token, hoặc JWT không hợp lệ', ['UNAUTHORIZED']),
            404: errorResponse('Không có lượt giữ, sai token hoặc không phải chủ lượt giữ', ['NOT_FOUND']),
            409: errorResponse('Lượt giữ đã chuyển thành đơn', ['INVALID_HOLD_STATE']),
            429: globalLimit,
            500: internalError,
          },
        },
      },
    },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
  };
}
