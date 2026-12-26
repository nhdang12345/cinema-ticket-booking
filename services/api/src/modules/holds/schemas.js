import { z } from 'zod';

export const MAX_SEATS_PER_HOLD = 8;

const uuid = z.uuid().transform((value) => value.toLowerCase());
export const idParams = z.strictObject({ id: uuid });
export const emptyQuery = z.strictObject({});
export const idempotencyKey = uuid;
export const holdToken = z.string().regex(/^[\w-]{43}$/);

export const holdCreate = z.strictObject({
  seatIds: z.array(uuid).min(1).max(MAX_SEATS_PER_HOLD)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Ghế bị trùng trong yêu cầu' })
    .meta({ uniqueItems: true, description: 'Mỗi ghế đôi tính là một đơn vị.' }),
});

export const holdDto = z.strictObject({
  holdId: z.uuid(), holdToken, showtimeId: z.uuid(), seatIds: z.array(z.uuid()), expiresAt: z.iso.datetime(),
});
export const availabilityDto = z.strictObject({
  showtimeId: z.uuid(), asOf: z.iso.datetime(),
  seats: z.array(z.strictObject({ seatId: z.uuid(), status: z.enum(['available', 'held', 'booked']) })),
});
export const detailDto = (schema) => z.strictObject({ data: schema });
