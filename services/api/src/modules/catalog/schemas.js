import { z } from 'zod';
import { scheduleFilters, validTimeRange } from '../showtimes/filters.js';

const text = (max) => z.string().trim().min(1).max(max);
const uuid = z.uuid().transform((value) => value.toLowerCase());
const url = z.url({ protocol: /^https?$/ }).trim().max(2048);
const integer = z.number().int().positive().max(2147483647);
const releaseDate = z.iso.date().refine((value) => !value.startsWith('0000-'),
  { message: 'Năm phát hành phải từ 0001 đến 9999' })
  .meta({ description: 'Ngày hợp lệ YYYY-MM-DD, năm từ 0001 đến 9999.' });
export const idParams = z.strictObject({ id: uuid });
export const emptyQuery = z.strictObject({});
export const seatType = z.enum(['standard', 'vip', 'double']);
const format = z.enum(['2D', '3D', 'IMAX']);
const patch = (fields) => z.strictObject(fields).partial()
  .refine((value) => Object.keys(value).length > 0).meta({ minProperties: 1 });
const uniqueIds = z.array(uuid).refine((ids) => new Set(ids).size === ids.length)
  .meta({ uniqueItems: true });

const genreFields = { name: text(80) };
export const genreCreate = z.strictObject(genreFields);
export const genrePatch = patch(genreFields);
const movieFields = {
  title: text(200), synopsis: text(5000), durationMinutes: integer,
  releaseDate, posterUrl: url, trailerUrl: url.nullable(),
  genreIds: uniqueIds.min(1).max(10), isActive: z.boolean(),
};
export const movieCreate = z.strictObject({
  ...movieFields, trailerUrl: movieFields.trailerUrl.default(null), isActive: z.boolean().default(true),
});
export const moviePatch = patch(movieFields);
const priceRuleFields = {
  cinemaId: uuid, format, seatType, amount: integer, isActive: z.boolean(),
};
export const priceRuleCreate = z.strictObject({
  ...priceRuleFields, isActive: z.boolean().default(true),
});
export const priceRulePatch = patch(priceRuleFields);
const comboFields = {
  name: text(100), description: text(1000), imageUrl: url, price: integer, isActive: z.boolean(),
};
export const comboCreate = z.strictObject({ ...comboFields, isActive: z.boolean().default(true) });
export const comboPatch = patch(comboFields);

const positiveInteger = (max) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number).pipe(z.number().int().max(max))
  .meta({ description: `Chuỗi số nguyên dương, tối đa ${max}.` });
const pagination = {
  page: positiveInteger(2147483647).prefault('1'),
  pageSize: positiveInteger(100).prefault('20'),
};
const sort = (fields, initial) => z.enum(fields.flatMap((field) => [`${field}:asc`, `${field}:desc`]))
  .default(initial);
const activeFilter = z.enum(['true', 'false']).transform((value) => value === 'true').optional();
export const genreQuery = z.strictObject({ ...pagination, sort: sort(['name'], 'name:asc') });
const movieQuery = z.strictObject({
  ...pagination, sort: sort(['releaseDate', 'title'], 'releaseDate:desc'),
  q: text(100).optional(), genreId: uuid.optional(),
});
export const publicMovieQuery = movieQuery.extend(scheduleFilters).refine(validTimeRange,
  { message: 'Khung giờ cần date, timeFrom và timeTo; timeFrom < timeTo' });
export const adminMovieQuery = movieQuery.extend({ isActive: activeFilter });
export const priceRuleQuery = z.strictObject({
  ...pagination, sort: sort(['amount'], 'amount:asc'), cinemaId: uuid.optional(),
  format: format.optional(), seatType: seatType.optional(), isActive: activeFilter,
});
export const publicComboQuery = z.strictObject({
  ...pagination, sort: sort(['name', 'price'], 'name:asc'),
});
export const adminComboQuery = publicComboQuery.extend({ isActive: activeFilter });

export const genreDto = z.strictObject({ id: z.uuid(), name: z.string() });
export const movieListDto = z.strictObject({
  id: z.uuid(), title: z.string(), posterUrl: z.string(), durationMinutes: z.number().int(),
  releaseDate, genres: z.array(genreDto), synopsis: z.string(),
});
export const movieDto = movieListDto.extend({ trailerUrl: z.string().nullable() });
export const adminMovieDto = movieDto.extend({ isActive: z.boolean() });
export const priceRuleDto = z.strictObject({
  id: z.uuid(), cinemaId: z.uuid(), format, seatType, amount: integer, isActive: z.boolean(),
});
export const comboDto = z.strictObject({
  id: z.uuid(), name: z.string(), description: z.string(), imageUrl: z.string(), price: integer,
});
export const adminComboDto = comboDto.extend({ isActive: z.boolean() });
export const detailDto = (schema) => z.strictObject({ data: schema });
export const listDto = (schema) => z.strictObject({
  data: z.array(schema),
  pagination: z.strictObject({
    page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int(),
  }),
});

export const comboIdsInput = uniqueIds;
export const seatSubtotalInput = z.strictObject({
  seatTypes: z.array(seatType),
  seatPrices: z.array(z.strictObject({ seatType, amount: integer }))
    .refine((prices) => new Set(prices.map((price) => price.seatType)).size === prices.length),
});
