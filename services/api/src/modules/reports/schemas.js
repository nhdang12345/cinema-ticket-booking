import { z } from 'zod';

export const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

const day = z.iso.date()
  .refine((value) => value >= '2000-01-01' && value <= '2099-12-31', 'Ngày phải từ năm 2000 đến 2099')
  .meta({ description: 'Ngày YYYY-MM-DD theo Asia/Ho_Chi_Minh, năm 2000–2099.' });

const range = z.strictObject({
  from: day,
  to: day,
  cinemaId: z.uuid().transform((value) => value.toLowerCase()).optional(),
});
const limit = (defaultValue) => z.string().regex(/^[1-9]\d*$/).transform(Number)
  .pipe(z.number().int().max(100)).prefault(String(defaultValue))
  .meta({ description: `Số dòng tối đa, 1–100, mặc định ${defaultValue}.` });

function checkRange({ from, to }, context) {
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
  if (days < 1) {
    context.addIssue({ code: 'custom', path: ['to'], message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi' });
  } else if (days > MAX_RANGE_DAYS) {
    context.addIssue({ code: 'custom', path: ['to'], message: `Khoảng thời gian tối đa ${MAX_RANGE_DAYS} ngày` });
  }
}

export const reportQuery = range.superRefine(checkRange);
export const topMoviesQuery = range.extend({ limit: limit(5) }).superRefine(checkRange);
export const byCinemaQuery = range.extend({ limit: limit(10) }).superRefine(checkRange);

const count = z.number().int().nonnegative();
const sales = { revenue: count, ticketsSold: count };
const occupancyRate = z.number().min(0).max(1);

export const summaryDto = z.strictObject({
  data: z.strictObject({ ...sales, bookings: count, comboRevenue: count, occupancyRate }),
});
export const revenueByDayDto = z.strictObject({
  data: z.array(z.strictObject({ date: z.iso.date(), ...sales })),
});
export const topMoviesDto = z.strictObject({
  data: z.array(z.strictObject({ movieId: z.uuid(), title: z.string(), ...sales, occupancyRate })),
});
export const byCinemaDto = z.strictObject({
  data: z.array(z.strictObject({ cinemaId: z.uuid(), name: z.string(), ...sales, occupancyRate })),
});
