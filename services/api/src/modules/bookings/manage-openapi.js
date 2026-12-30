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

const requestId = { 'x-request-id': { schema: { type: 'string' }, description: 'Mã request' } };
const headers = {
  ...requestId,
  'Cache-Control': { schema: { type: 'string', const: 'no-store' }, description: 'Không lưu cache' },
};

const errorMessages = {
  VALIDATION_ERROR: 'Dữ liệu đầu vào không hợp lệ',
  INVALID_JSON: 'JSON không hợp lệ',
  UNAUTHORIZED: 'Thiếu token xác thực',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này',
  NOT_FOUND: 'Không tìm thấy tài nguyên',
  CANCELLATION_NOT_ALLOWED: 'Đơn không còn được phép hủy',
  TICKET_ALREADY_CHECKED_IN: 'Vé đã được soát',
  TICKET_NOT_VALID: 'Vé không có hiệu lực để soát lúc này',
  PAYLOAD_TOO_LARGE: 'Dữ liệu gửi lên vượt quá giới hạn cho phép',
  RATE_LIMITED: 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau',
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

const bookingId = '5a1e8f20-3b47-4c6d-9e12-7f8a0b3c4d05';
const showtimeId = '3f0a6c1e-6d0b-4c55-9b1a-2f6f0c7a1d01';
const ticketId = '9d4c2b1a-0f8e-4d7c-8b6a-5e3f2a1d0c06';
const seatId = '11111111-1111-4111-8111-111111111111';
const credentials = { bookingCode: '7K3M9QXA2B', email: 'khach@example.com' };
const showtime = {
  id: showtimeId, movieTitle: 'Phim mẫu', cinemaName: 'Rạp mẫu', roomName: 'Phòng 1', format: '2D',
  startsAt: '2027-01-10T12:00:00.000Z', endsAt: '2027-01-10T14:00:00.000Z',
};
const summary = {
  bookingCode: credentials.bookingCode, status: 'confirmed', refundStatus: 'none',
  createdAt: '2027-01-09T12:00:00.000Z', showtime, totalAmount: 80000,
};
const detail = {
  ...summary, paymentExpiresAt: '2027-01-09T12:10:00.000Z', seatTotal: 80000, comboTotal: 0, canCancel: true,
  seats: [{ seatId, label: 'A1', seatType: 'standard', unitPrice: 80000 }],
  combos: [], tickets: [{ id: ticketId, seatLabel: 'A1', status: 'issued' }],
};
const contact = { fullName: 'Nguyễn Văn A', email: credentials.email };
const listItem = { id: bookingId, ...summary, seatLabels: ['A1'] };
const cancelled = { bookingCode: credentials.bookingCode, status: 'cancelled', refundStatus: 'pending' };
const list = (item) => ({ data: [item], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } });

const effectiveStatusNote = 'Lọc status theo trạng thái hiệu lực: đơn chờ thanh toán đã quá hạn được tính là expired.';
const checkInWindow = 'từ 60 phút trước startsAt đến trước endsAt';

export function buildBookingManageOpenApi() {
  const paths = {};
  function add(method, path, operationId, summaryText, {
    description, query = s.emptyQuery, body, bodyExample, bodyRequired = true, roles = [], dto, example,
    notFound, conflict, limited = false,
  }) {
    const parameters = path.includes('{id}') ? [{
      name: 'id', in: 'path', required: true, schema: jsonSchema(s.idParams).properties.id,
      example: path.startsWith('/me') ? bookingId : showtimeId,
    }] : [];
    for (const [name, schema] of Object.entries(jsonSchema(query).properties)) {
      parameters.push({ name, in: 'query', required: false, schema });
    }
    paths[path] = { ...paths[path], [method]: {
      operationId, summary: summaryText, ...(description ? { description } : {}),
      tags: ['Booking management'], parameters,
      security: roles.length ? [{ bearerAuth: [] }] : [],
      ...(roles.length ? { 'x-roles': roles } : {}),
      'x-reject-unknown-query': true,
      ...(body ? { requestBody: {
        required: bodyRequired, content: { 'application/json': { schema: jsonSchema(body), example: bodyExample } },
      } } : {}),
      responses: {
        200: {
          description: 'Thành công', headers,
          content: { 'application/json': { schema: jsonSchema(dto), example } },
        },
        400: errorResponse('Sai path, query hoặc body', ['VALIDATION_ERROR', ...(body ? ['INVALID_JSON'] : [])]),
        ...(roles.length ? {
          401: errorResponse('Thiếu JWT hoặc JWT không hợp lệ', ['UNAUTHORIZED']),
          403: errorResponse('Role không được phép hoặc tài khoản chưa gán rạp', ['FORBIDDEN']),
        } : {}),
        ...(notFound ? { 404: errorResponse(notFound, ['NOT_FOUND']) } : {}),
        ...(conflict ? { 409: errorResponse(...conflict) } : {}),
        ...(body ? { 413: errorResponse('Body quá lớn', ['PAYLOAD_TOO_LARGE'], requestId) } : {}),
        429: errorResponse(limited ? 'Vượt hạn mức chung hoặc hạn mức riêng của route' : 'Vượt hạn mức request chung',
          ['RATE_LIMITED'], requestId),
        500: errorResponse('Lỗi máy chủ', ['INTERNAL_ERROR']),
      },
    } };
  }

  const cancelConflict = ['Đơn đã quá hạn, thất bại, có vé đã soát hoặc còn dưới 60 phút tới giờ chiếu',
    ['CANCELLATION_NOT_ALLOWED']];
  const cancelNote = 'Đơn chờ thanh toán hủy được tới hạn thanh toán; đơn đã xác nhận hủy được tới đúng 60 phút trước giờ '
    + 'chiếu nếu chưa có vé nào được soát. Hủy lại đơn đã hủy trả 200 với cùng kết quả. Đã thu tiền thì refundStatus là pending.';

  add('post', '/bookings/lookup', 'lookupBooking', 'Tra cứu đơn bằng mã đơn và email', {
    description: 'Không trả họ tên, số điện thoại; email đã che. Sai mã hay sai email đều nhận cùng một lỗi 404. '
      + 'canCancel luôn là false với đơn đặt bằng tài khoản, vì đơn đó chỉ hủy được ở /me/bookings.',
    body: s.guestCredentials, bodyExample: credentials, limited: true,
    dto: s.dataDto(s.bookingLookupDto), example: { data: { ...detail, maskedEmail: 'k***@example.com' } },
    notFound: 'Mã đơn và email không khớp đơn nào',
  });
  add('post', '/bookings/cancel', 'cancelGuestBooking', 'Khách vãng lai hủy đơn', {
    description: cancelNote, body: s.guestCredentials, bodyExample: credentials, limited: true,
    dto: s.dataDto(s.cancelDto), example: { data: cancelled },
    notFound: 'Mã đơn và email không khớp, hoặc đơn thuộc một tài khoản', conflict: cancelConflict,
  });
  add('get', '/me/bookings', 'listMyBookings', 'Đơn của tôi', {
    description: effectiveStatusNote, roles: ['customer'], query: s.myBookingsQuery,
    dto: s.listDto(s.bookingListItemDto), example: list(listItem),
  });
  add('get', '/me/bookings/{id}', 'getMyBooking', 'Chi tiết một đơn của tôi', {
    roles: ['customer'], dto: s.dataDto(s.bookingDetailDto),
    example: { data: { id: bookingId, ...detail, contact: { ...contact, phone: null } } },
    notFound: 'Không có đơn hoặc đơn của người khác',
  });
  add('post', '/me/bookings/{id}/cancel', 'cancelMyBooking', 'Hủy đơn của tôi', {
    description: cancelNote, roles: ['customer'], body: s.emptyBody, bodyExample: {}, bodyRequired: false,
    dto: s.dataDto(s.cancelDto), example: { data: cancelled },
    notFound: 'Không có đơn hoặc đơn của người khác', conflict: cancelConflict,
  });
  add('get', '/admin/bookings', 'listAdminBookings', 'Danh sách đơn theo phạm vi rạp', {
    description: `Manager chỉ thấy đơn của rạp mình. ${effectiveStatusNote}`,
    roles: ['manager', 'admin'], query: s.adminBookingsQuery,
    dto: s.listDto(s.adminBookingDto), example: list({ ...listItem, contact }),
    notFound: 'Manager lọc theo rạp khác',
  });
  const checkers = ['staff', 'manager', 'admin'];
  add('get', '/admin/check-in/showtimes', 'listCheckInShowtimes', 'Các suất đang mở soát vé', {
    description: `Suất không còn là draft, ${checkInWindow}. Sắp theo startsAt, tối đa 100 suất.`,
    roles: checkers, dto: s.dataDto(z.array(s.showtimeDto).max(100)), example: { data: [showtime] },
  });
  add('get', '/admin/showtimes/{id}/attendees', 'listAttendees', 'Danh sách khách theo ghế', {
    description: 'Sắp theo hàng rồi cột ghế. Không gồm vé đã hủy.',
    roles: checkers, query: s.attendeesQuery, dto: s.listDto(s.attendeeDto),
    example: list({
      ticketId, seatLabel: 'A1', guestName: contact.fullName, status: 'checked_in',
      checkedInAt: '2027-01-10T11:30:00.000Z',
    }),
    notFound: 'Không có suất hoặc suất thuộc rạp khác',
  });
  add('post', '/admin/showtimes/{id}/check-ins', 'checkInTicket', 'Soát một vé bằng mã QR', {
    description: `Mỗi vé soát được đúng một lần, ${checkInWindow}.`,
    roles: checkers, body: s.checkInBody, bodyExample: { qrToken: 'EXAMPLE_qr_token_'.padEnd(43, '0') }, limited: true,
    dto: s.dataDto(s.checkInDto),
    example: { data: { ticketId, seatLabel: 'A1', status: 'checked_in', checkedInAt: '2027-01-10T11:30:00.000Z' } },
    notFound: 'Suất ngoài phạm vi, mã QR không tồn tại hoặc thuộc suất khác',
    conflict: ['Vé đã soát, đã hủy, đơn chưa xác nhận hoặc ngoài giờ soát vé',
      ['TICKET_ALREADY_CHECKED_IN', 'TICKET_NOT_VALID']],
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'TV3 D7 - Booking management', version: '0.1.0',
      description: 'Đặc tả tra cứu, hủy đơn, quản lý đơn và soát vé, sinh từ Zod.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: [{ name: 'Booking management', description: 'Tra cứu, hủy đơn, đơn của tôi, quản lý đơn và soát vé' }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
  };
}
