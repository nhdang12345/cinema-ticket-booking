import { z } from 'zod';
import { cinemaDto, seatMapDto } from '../cinemas/schemas.js';
import { scheduleFilters, validTimeRange } from './filters.js';

const uuid = z.uuid().transform((value) => value.toLowerCase());
export const idParams = z.strictObject({ id: uuid });
export const emptyQuery = z.strictObject({});
export const status = z.enum(['draft', 'on_sale', 'started', 'completed']);
const format = z.enum(['2D', '3D', 'IMAX']);
const timestamp = z.iso.datetime({ offset: true }).max(40)
  .refine((value) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999;
  }).transform((value) => new Date(value).toISOString())
  .meta({ description: 'ISO 8601 có Z hoặc offset; năm UTC từ 0001 đến 9999; chuẩn hóa UTC mili giây.' });
const fields = { movieId: uuid, roomId: uuid, format, startsAt: timestamp };
export const showtimeCreate = z.strictObject(fields);
export const showtimePatch = z.strictObject(fields).partial()
  .refine((value) => Object.keys(value).length > 0).meta({ minProperties: 1 });
export const statusPatch = z.strictObject({ status });
const positiveInteger = (max) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number).pipe(z.number().int().max(max));
const listQuery = z.strictObject({
  page: positiveInteger(2147483647).prefault('1'),
  pageSize: positiveInteger(100).prefault('20'),
  sort: z.enum(['startsAt:asc', 'startsAt:desc']).default('startsAt:asc'),
  ...scheduleFilters, movieId: uuid.optional(),
});
export const publicQuery = listQuery.refine(validTimeRange,
  { message: 'Khung giờ cần date, timeFrom và timeTo; timeFrom < timeTo' });
export const adminQuery = listQuery.extend({ roomId: uuid.optional(), status: status.optional() })
  .refine(validTimeRange, { message: 'Khung giờ cần date, timeFrom và timeTo; timeFrom < timeTo' });
export const seatPriceDto = z.strictObject({
  seatType: z.enum(['standard', 'vip', 'double']), amount: z.number().int().positive().max(2147483647),
});
export const showtimeDto = z.strictObject({
  id: z.uuid(), movieId: z.uuid(), roomId: z.uuid(), cinemaId: z.uuid(), format,
  startsAt: z.iso.datetime(), endsAt: z.iso.datetime(), status,
  movie: z.strictObject({ id: z.uuid(), title: z.string(), durationMinutes: z.number().int().positive() }),
  cinema: cinemaDto,
  room: z.strictObject({ id: z.uuid(), name: z.string() }),
});
export const showtimeDetailDto = showtimeDto.extend({ seatPrices: z.array(seatPriceDto) });
export { seatMapDto };
export const detailDto = (schema) => z.strictObject({ data: schema });
export const listDto = z.strictObject({
  data: z.array(showtimeDto),
  pagination: z.strictObject({
    page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int(),
  }),
});
