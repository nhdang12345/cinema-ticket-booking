import { z } from 'zod';

const text = (max) => z.string().trim().min(1).max(max);
export const idParams = z.strictObject({ id: z.uuid() });
const cinemaFields = {
  name: text(100), city: text(100), address: text(300), isActive: z.boolean(),
};
export const cinemaCreate = z.strictObject({
  ...cinemaFields, isActive: cinemaFields.isActive.default(true),
});
export const cinemaPatch = z.strictObject(cinemaFields).partial()
  .refine((value) => Object.keys(value).length > 0).meta({ minProperties: 1 });
const formats = z.array(z.enum(['2D', '3D', 'IMAX'])).min(1).max(3)
  .refine((items) => new Set(items).size === items.length).meta({ uniqueItems: true });
export const roomCreate = z.strictObject({
  cinemaId: z.uuid(), name: text(80), formats, isActive: z.boolean().default(true),
});
export const roomPatch = z.strictObject({ name: text(80), formats, isActive: z.boolean() })
  .partial().refine((value) => Object.keys(value).length > 0).meta({ minProperties: 1 });
export const seatInput = z.strictObject({
  label: text(20), rowIndex: z.number().int().min(0).max(49),
  columnIndex: z.number().int().min(0).max(49),
  seatType: z.enum(['standard', 'vip', 'double']),
});
export const seatMapInput = z.strictObject({ seats: z.array(seatInput).max(500) })
  .refine(({ seats }) => new Set(seats.map((s) => s.label)).size === seats.length,
    { message: 'Nhãn ghế không được trùng' })
  .refine(({ seats }) => new Set(seats.map((s) => `${s.rowIndex}:${s.columnIndex}`)).size === seats.length,
    { message: 'Vị trí ghế không được trùng' })
  .meta({ description: 'Nhãn ghế sau trim và cặp rowIndex/columnIndex phải duy nhất trong phòng.' });

const positiveInteger = (max) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number).pipe(z.number().int().max(max))
  .meta({ description: `Chuỗi số nguyên dương, tối đa ${max}.` });
const pagination = {
  page: positiveInteger(2147483647).prefault('1'),
  pageSize: positiveInteger(100).prefault('20'),
  sort: z.enum(['name:asc', 'name:desc']).default('name:asc'),
};
const activeFilter = z.enum(['true', 'false']).transform((v) => v === 'true').optional();
export const publicCinemaQuery = z.strictObject({ ...pagination, city: text(100).optional() });
export const adminCinemaQuery = z.strictObject({
  ...pagination, city: text(100).optional(), isActive: activeFilter,
});
export const roomQuery = z.strictObject({
  ...pagination, cinemaId: z.uuid().optional(), isActive: activeFilter,
});

export const cinemaDto = z.strictObject({
  id: z.uuid(), name: z.string(), city: z.string(), address: z.string(),
});
export const adminCinemaDto = cinemaDto.extend({ isActive: z.boolean() });
export const roomDto = z.strictObject({
  id: z.uuid(), cinemaId: z.uuid(), name: z.string(),
  formats: z.array(z.enum(['2D', '3D', 'IMAX'])), isActive: z.boolean(),
});
export const seatMapDto = z.strictObject({
  roomId: z.uuid(), seats: z.array(seatInput.extend({
    id: z.uuid(), roomId: z.uuid(), capacity: z.number().int().min(1).max(2),
  })),
});
export const detailDto = (schema) => z.strictObject({ data: schema });
export const listDto = (schema) => z.strictObject({
  data: z.array(schema),
  pagination: z.strictObject({
    page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int(),
  }),
});
