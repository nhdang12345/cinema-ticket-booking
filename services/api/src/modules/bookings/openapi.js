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

const bookingId = '5a1c8e20-3b47-4d19-8f6e-2c9d7b0a4e01';
const holdId = '8c5d2b7a-1e34-4f8a-a6c9-5b0e7d3f2a02';
const comboId = '6e2f9d31-4c58-4e2a-9a7f-3d0e8c1b5f02';
const holdToken = 'EXAMPLE_hold_token_'.padEnd(43, '0');
const paymentExpiresAt = '2027-01-10T12:10:00.000Z';

const requestId = { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } };
const headers = {
  ...requestId,
  'Cache-Control': { schema: { type: 'string', const: 'no-store' }, description: 'Không lưu cache' },
};

const errorMessages = {
  VALIDATION_ERROR: 'Dữ liệu đầu vào không hợp lệ',
  INVALID_JSON: 'JSON không hợp lệ',
  UNAUTHORIZED: 'Thiếu hoặc sai thông tin xác thực',
  FORBIDDEN: 'Chỉ khách hàng được đặt vé',
  NOT_FOUND: 'Không tìm thấy tài nguyên',
  HOLD_EXPIRED: 'Lượt giữ ghế đã hết hạn',
  INVALID_HOLD_STATE: 'Lượt giữ ghế đã chuyển thành đơn',
  IDEMPOTENCY_CONFLICT: 'Idempotency-Key đã dùng cho yêu cầu khác',
  SHOWTIME_NOT_BOOKABLE: 'Suất chiếu không còn nhận đặt vé',
  PRICE_RULE_MISSING: 'Suất chiếu thiếu giá ghế',
  PAYMENT_WINDOW_CLOSED: 'Đơn không còn chờ thanh toán',
  PAYLOAD_TOO_LARGE: 'Dữ liệu gửi lên vượt quá giới hạn cho phép',
  RATE_LIMITED: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  INTERNAL_ERROR: 'Đã có lỗi xảy ra',
  SERVICE_UNAVAILABLE: 'Dịch vụ thanh toán chưa sẵn sàng, vui lòng thử lại',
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
const holdTokenHeader = (required, description) => ({
  name: 'X-Hold-Token', in: 'header', required, schema: jsonSchema(s.holdToken), description, example: holdToken,
});
const optionalAuth = [{}, { bearerAuth: [] }];
const internalError = errorResponse('Lỗi máy chủ', ['INTERNAL_ERROR']);
const tooLarge = errorResponse('Body quá lớn', ['PAYLOAD_TOO_LARGE'], requestId);

export function buildBookingOpenApi() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'TV3 D6 - Bookings', version: '0.1.0',
      description: 'Đặc tả tạo đơn và mở phiên thanh toán, sinh từ Zod.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Bookings', description: 'Tạo đơn từ lượt giữ ghế và mở phiên thanh toán' }],
    paths: {
      '/bookings': {
        post: {
          operationId: 'createBooking',
          summary: 'Chuyển lượt giữ ghế thành đơn chờ thanh toán',
          description: 'Giá ghế và combo được chốt lúc tạo đơn. Hạn thanh toán là hạn của lượt giữ. '
            + 'Gửi lại cùng Idempotency-Key và cùng body nhận lại đúng đơn đó. '
            + 'Có Authorization thì JWT phải hợp lệ và role là customer.',
          tags: ['Bookings'],
          parameters: [
            holdTokenHeader(true, 'holdToken nhận được khi giữ ghế. Không đưa vào URL hoặc log.'),
            {
              name: 'Idempotency-Key', in: 'header', required: true, schema: jsonSchema(s.idempotencyKey),
              description: 'UUID do client tạo cho mỗi lần đặt; dùng lại khi gửi lại cùng yêu cầu.',
              example: 'd1b7f3c4-92ae-4d06-8f5b-7a1c3e9b4d03',
            },
          ],
          security: optionalAuth,
          'x-reject-unknown-query': true,
          requestBody: { required: true, content: json(s.bookingCreate, {
            holdId, combos: [{ comboId, quantity: 2 }],
            contact: { fullName: 'Nguyễn Văn A', email: 'khach@example.com', phone: '0900000000' },
          }) },
          responses: {
            201: {
              description: 'Đã tạo đơn, hoặc đơn đã có của cùng Idempotency-Key', headers,
              content: json(s.dataDto(s.bookingDetailDto), { data: {
                id: bookingId, bookingCode: 'EXAMP7E001', status: 'pending_payment', refundStatus: 'none',
                createdAt: '2027-01-10T12:01:00.000Z', paymentExpiresAt,
                showtime: {
                  id: '3f0a6c1e-6d0b-4c55-9b1a-2f6f0c7a1d01', movieTitle: 'Phim mẫu', cinemaName: 'Rạp mẫu',
                  roomName: 'Phòng 1', format: '2D',
                  startsAt: '2027-01-10T13:00:00.000Z', endsAt: '2027-01-10T15:00:00.000Z',
                },
                seatTotal: 80000, comboTotal: 100000, totalAmount: 180000, canCancel: true,
                seats: [{
                  seatId: '11111111-1111-4111-8111-111111111111', label: 'A1', seatType: 'standard', unitPrice: 80000,
                }],
                combos: [{ comboId, name: 'Combo bắp nước', quantity: 2, unitPrice: 50000 }],
                tickets: [],
                contact: { fullName: 'Nguyễn Văn A', email: 'khach@example.com', phone: '0900000000' },
              } }),
            },
            400: errorResponse('Sai query, body, JSON hoặc thiếu/sai Idempotency-Key', ['VALIDATION_ERROR', 'INVALID_JSON']),
            401: errorResponse('Thiếu/sai X-Hold-Token, JWT không hợp lệ hoặc tài khoản bị khóa', ['UNAUTHORIZED']),
            403: errorResponse('Role khác customer', ['FORBIDDEN']),
            404: errorResponse('Không có lượt giữ, sai token, sai chủ hoặc combo không còn bán', ['NOT_FOUND']),
            409: errorResponse('Lượt giữ không dùng được, key đã dùng cho nội dung khác hoặc suất không nhận đặt vé', [
              'HOLD_EXPIRED', 'INVALID_HOLD_STATE', 'IDEMPOTENCY_CONFLICT', 'SHOWTIME_NOT_BOOKABLE', 'PRICE_RULE_MISSING',
            ]),
            413: tooLarge,
            429: errorResponse('Gửi quá nhiều request', ['RATE_LIMITED']),
            500: internalError,
          },
        },
      },
      '/bookings/{id}/payment-sessions': {
        post: {
          operationId: 'createPaymentSession',
          summary: 'Mở phiên thanh toán; gọi lại nhận cùng một phiên',
          description: 'Đơn của tài khoản cần JWT của đúng người đó. Đơn của khách vãng lai cần X-Hold-Token '
            + 'của lượt giữ ghế đã tạo ra đơn. Không gửi body hoặc gửi {}.',
          tags: ['Bookings'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id, example: bookingId },
            holdTokenHeader(false, 'Bắt buộc với đơn của khách vãng lai. Không đưa vào URL hoặc log.'),
          ],
          security: optionalAuth,
          'x-reject-unknown-query': true,
          requestBody: { required: false, content: json(z.strictObject({}), {}) },
          responses: {
            201: {
              description: 'Phiên thanh toán của đơn', headers,
              content: json(s.dataDto(s.paymentSessionDto), { data: {
                paymentId: '7b3e0f42-5d69-4f3b-8b80-4e1f9d2c6a03',
                checkoutUrl: 'https://payment.example.com/api/checkout/EXAMPLE', expiresAt: paymentExpiresAt,
              } }),
            },
            400: errorResponse('Sai ID, query, JSON hoặc body có dữ liệu', ['VALIDATION_ERROR', 'INVALID_JSON']),
            401: errorResponse('Không có JWT lẫn X-Hold-Token đúng dạng, hoặc JWT không hợp lệ', ['UNAUTHORIZED']),
            403: errorResponse('Role khác customer', ['FORBIDDEN']),
            404: errorResponse('Không có đơn hoặc không phải chủ đơn', ['NOT_FOUND']),
            409: errorResponse('Đơn không còn chờ thanh toán hoặc đã quá hạn', ['PAYMENT_WINDOW_CLOSED']),
            413: tooLarge,
            // Hạn mức chung chạy trước khi route đặt Cache-Control.
            429: errorResponse('Vượt hạn mức request chung', ['RATE_LIMITED'], requestId),
            500: internalError,
            503: errorResponse('Không gọi được Payment hoặc chưa cấu hình', ['SERVICE_UNAVAILABLE']),
          },
        },
      },
    },
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
  };
}
