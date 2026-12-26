import { describe, expect, it } from 'vitest';
import { buildBookingManageOpenApi } from '../src/modules/bookings/manage-openapi.js';
import * as s from '../src/modules/bookings/schemas.js';

const document = buildBookingManageOpenApi();
const operations = Object.fromEntries(Object.values(document.paths)
  .flatMap((methods) => Object.values(methods)).map((operation) => [operation.operationId, operation]));
const example = (part) => part.content['application/json'].example;
const checkers = ['staff', 'manager', 'admin'];

describe('D7 OpenAPI', () => {
  it('có đúng các route của D7', () => {
    expect(Object.entries(document.paths).flatMap(([path, methods]) => Object.keys(methods).map((m) => `${m} ${path}`)))
      .toEqual([
        'post /bookings/lookup', 'post /bookings/cancel', 'get /me/bookings', 'get /me/bookings/{id}',
        'post /me/bookings/{id}/cancel', 'get /admin/bookings', 'get /admin/check-in/showtimes',
        'get /admin/showtimes/{id}/attendees', 'post /admin/showtimes/{id}/check-ins',
      ]);
    expect(Object.keys(operations)).toHaveLength(9);
  });

  it.each([
    ['lookupBooking', undefined, ['200', '400', '404', '413', '429', '500']],
    ['cancelGuestBooking', undefined, ['200', '400', '404', '409', '413', '429', '500']],
    ['listMyBookings', ['customer'], ['200', '400', '401', '403', '429', '500']],
    ['getMyBooking', ['customer'], ['200', '400', '401', '403', '404', '429', '500']],
    ['cancelMyBooking', ['customer'], ['200', '400', '401', '403', '404', '409', '413', '429', '500']],
    ['listAdminBookings', ['manager', 'admin'], ['200', '400', '401', '403', '404', '429', '500']],
    ['listCheckInShowtimes', checkers, ['200', '400', '401', '403', '429', '500']],
    ['listAttendees', checkers, ['200', '400', '401', '403', '404', '429', '500']],
    ['checkInTicket', checkers, ['200', '400', '401', '403', '404', '409', '413', '429', '500']],
  ])('%s khai báo đủ role, status và header', (id, roles, statuses) => {
    const operation = operations[id];
    expect(operation['x-roles']).toEqual(roles);
    expect(operation.security).toEqual(roles ? [{ bearerAuth: [] }] : []);
    expect(operation['x-reject-unknown-query']).toBe(true);
    expect(operation.tags).toEqual([document.tags[0].name]);
    expect(Object.keys(operation.responses)).toEqual(statuses);
    for (const [status, response] of Object.entries(operation.responses)) {
      expect(response.headers).toHaveProperty('x-request-id');
      if (!['413', '429'].includes(status)) expect(response.headers['Cache-Control'].schema.const).toBe('no-store');
      if (Number(status) < 400) continue;
      const examples = Object.entries(response.content['application/json'].examples);
      expect(examples.length).toBeGreaterThan(0);
      for (const [code, { value }] of examples) {
        expect(value).toEqual({ error: { code, message: expect.any(String) } });
        expect(response.description).toContain(code);
      }
    }
  });

  it('nêu đủ mã lỗi 409', () => {
    const codes = (id) => Object.keys(operations[id].responses[409].content['application/json'].examples);
    expect(codes('cancelGuestBooking')).toEqual(['CANCELLATION_NOT_ALLOWED']);
    expect(codes('cancelMyBooking')).toEqual(['CANCELLATION_NOT_ALLOWED']);
    expect(codes('checkInTicket')).toEqual(['TICKET_ALREADY_CHECKED_IN', 'TICKET_NOT_VALID']);
  });

  it.each([
    ['lookupBooking', s.dataDto(s.bookingLookupDto), s.guestCredentials],
    ['cancelGuestBooking', s.dataDto(s.cancelDto), s.guestCredentials],
    ['listMyBookings', s.listDto(s.bookingListItemDto)],
    ['getMyBooking', s.dataDto(s.bookingDetailDto)],
    ['cancelMyBooking', s.dataDto(s.cancelDto), s.emptyBody],
    ['listAdminBookings', s.listDto(s.adminBookingDto)],
    ['listCheckInShowtimes', s.dataDto(s.showtimeDto.array())],
    ['listAttendees', s.listDto(s.attendeeDto)],
    ['checkInTicket', s.dataDto(s.checkInDto), s.checkInBody],
  ])('ví dụ của %s phù hợp schema Zod', (id, dto, body) => {
    const operation = operations[id];
    expect(dto.safeParse(example(operation.responses[200])).error).toBeUndefined();
    expect(Boolean(operation.requestBody)).toBe(Boolean(body));
    if (body) expect(body.safeParse(example(operation.requestBody)).error).toBeUndefined();
  });

  it('mô tả đủ query lọc và chỉ body hủy đơn của tôi là tùy chọn', () => {
    const query = (id) => operations[id].parameters.filter((item) => item.in === 'query').map((item) => item.name);
    expect(query('listMyBookings')).toEqual(['page', 'pageSize', 'status', 'sort']);
    expect(query('listAdminBookings')).toEqual(['page', 'pageSize', 'status', 'sort', 'showtimeId', 'cinemaId']);
    expect(query('listAttendees')).toEqual(['page', 'pageSize', 'status']);
    const optional = Object.values(operations).filter((item) => item.requestBody?.required === false);
    expect(optional.map((item) => item.operationId)).toEqual(['cancelMyBooking']);
  });

  it('không dùng $ref nên ghép được vào tài liệu chung', () => {
    expect(JSON.stringify(document.paths)).not.toContain('"$ref"');
  });
});
