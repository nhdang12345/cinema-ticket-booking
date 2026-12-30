import { z } from 'zod';

const uuid = z.uuid().transform((value) => value.toLowerCase());
const money = z.number().int().min(0).max(2147483647);
const datetime = z.iso.datetime();

export const idParams = z.strictObject({ id: uuid });
export const emptyQuery = z.strictObject({});
// Các POST không cần dữ liệu: không gửi body hoặc gửi {}.
export const emptyBody = z.strictObject({}).optional();
export const idempotencyKey = uuid;
export const holdToken = z.string().regex(/^[\w-]{43}$/);
export const qrToken = z.string().regex(/^[\w-]{43}$/);

export const bookingStatus = z.enum(['pending_payment', 'confirmed', 'payment_failed', 'expired', 'cancelled']);
export const refundStatus = z.enum(['none', 'pending', 'refunded', 'failed']);
export const ticketStatus = z.enum(['issued', 'checked_in', 'void']);

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const bookingCode = z.string().trim().toUpperCase().regex(/^[0-9A-HJKMNP-TV-Z]{10}$/);

export const bookingCreate = z.strictObject({
  holdId: uuid,
  combos: z.array(z.strictObject({ comboId: uuid, quantity: z.number().int().min(1).max(10) })).max(20)
    .refine((items) => new Set(items.map((item) => item.comboId)).size === items.length, { message: 'Combo bị trùng' }),
  contact: z.strictObject({
    fullName: z.string().trim().min(1).max(150),
    email,
    phone: z.string().trim().regex(/^\+?\d{9,15}$/).optional(),
  }),
});
export const guestCredentials = z.strictObject({ bookingCode, email });
export const checkInBody = z.strictObject({ qrToken });

const positiveInteger = (max) => z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(max));
const paging = { page: positiveInteger(2147483647).prefault('1'), pageSize: positiveInteger(100).prefault('20') };
const sort = z.enum(['createdAt:asc', 'createdAt:desc']).default('createdAt:desc');
export const myBookingsQuery = z.strictObject({ ...paging, status: bookingStatus.optional(), sort });
export const adminBookingsQuery = z.strictObject({
  ...paging, status: bookingStatus.optional(), sort, showtimeId: uuid.optional(), cinemaId: uuid.optional(),
});
export const attendeesQuery = z.strictObject({ ...paging, status: z.enum(['issued', 'checked_in']).optional() });

export const showtimeDto = z.strictObject({
  id: z.uuid(), movieTitle: z.string(), cinemaName: z.string(), roomName: z.string(),
  format: z.enum(['2D', '3D', 'IMAX']), startsAt: datetime, endsAt: datetime,
});
const summary = {
  bookingCode: z.string(), status: bookingStatus, refundStatus, createdAt: datetime, showtime: showtimeDto,
  totalAmount: money,
};
const detail = {
  ...summary, paymentExpiresAt: datetime, seatTotal: money, comboTotal: money,
  canCancel: z.boolean(),
  seats: z.array(z.strictObject({
    seatId: z.uuid(), label: z.string(), seatType: z.enum(['standard', 'vip', 'double']), unitPrice: money,
  })),
  combos: z.array(z.strictObject({
    comboId: z.uuid(), name: z.string(), quantity: z.number().int(), unitPrice: money,
  })),
  tickets: z.array(z.strictObject({ id: z.uuid(), seatLabel: z.string(), status: ticketStatus })),
};
export const bookingDetailDto = z.strictObject({
  id: z.uuid(), ...detail,
  contact: z.strictObject({ fullName: z.string(), email: z.string(), phone: z.string().nullable() }),
});
// Bản tra cứu cho khách vãng lai: không có họ tên, số điện thoại; email đã che.
export const bookingLookupDto = z.strictObject({ ...detail, maskedEmail: z.string() });
export const bookingListItemDto = z.strictObject({ id: z.uuid(), ...summary, seatLabels: z.array(z.string()) });
export const adminBookingDto = bookingListItemDto.extend({
  contact: z.strictObject({ fullName: z.string(), email: z.string() }),
});
export const paymentSessionDto = z.strictObject({ paymentId: z.uuid(), checkoutUrl: z.url(), expiresAt: datetime });
export const cancelDto = z.strictObject({ bookingCode: z.string(), status: bookingStatus, refundStatus });
export const attendeeDto = z.strictObject({
  ticketId: z.uuid(), seatLabel: z.string(), guestName: z.string(),
  status: z.enum(['issued', 'checked_in']), checkedInAt: datetime.nullable(),
});
export const checkInDto = z.strictObject({
  ticketId: z.uuid(), seatLabel: z.string(), status: z.literal('checked_in'), checkedInAt: datetime,
});
export const dataDto = (schema) => z.strictObject({ data: schema });
export const listDto = (schema) => z.strictObject({
  data: z.array(schema),
  pagination: z.strictObject({
    page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int(),
  }),
});
