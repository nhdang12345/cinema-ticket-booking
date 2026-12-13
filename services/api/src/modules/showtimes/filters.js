import { z } from 'zod';

export const scheduleFilterDescription = 'Ngày và giờ lọc theo Asia/Ho_Chi_Minh, áp dụng trên startsAt. '
  + 'date lấy từ 00:00 đến trước 00:00 ngày kế tiếp. timeFrom/timeTo dùng HH:mm, phải gửi theo cặp cùng date, '
  + 'timeFrom < timeTo; lấy biên đầu, bỏ biên cuối, không qua đêm. Query lạ hoặc lặp trả 400.';

export const scheduleFilters = {
  cinemaId: z.uuid().transform((value) => value.toLowerCase()).optional(),
  date: z.iso.date().refine((value) => !value.startsWith('0000-'))
    .meta({ description: 'Ngày YYYY-MM-DD, năm 0001–9999, theo Asia/Ho_Chi_Minh; lấy đầu ngày, bỏ đầu ngày kế tiếp.' }).optional(),
  format: z.enum(['2D', '3D', 'IMAX']).optional(),
  timeFrom: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
    .meta({ description: 'HH:mm giờ Việt Nam, gồm biên đầu; phải gửi cùng date và timeTo, timeFrom < timeTo.' }).optional(),
  timeTo: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
    .meta({ description: 'HH:mm giờ Việt Nam, không gồm biên cuối; phải gửi cùng date và timeFrom, không qua đêm.' }).optional(),
};

export const validTimeRange = ({ date, timeFrom, timeTo }) => (
  timeFrom === undefined && timeTo === undefined
) || (date !== undefined && timeFrom !== undefined && timeTo !== undefined && timeFrom < timeTo);

// Các query dùng cùng alias s (suất), r (phòng), c (rạp), m (phim).
export function applyScheduleFilters(query, input) {
  if (input.movieId) query.where('s.movie_id', input.movieId);
  if (input.cinemaId) query.where('r.cinema_id', input.cinemaId);
  if (input.format) query.where('s.format', input.format);
  if (input.date) {
    query.whereRaw("s.starts_at >= ((?::date + ?::time) AT TIME ZONE 'Asia/Ho_Chi_Minh')",
      [input.date, input.timeFrom ?? '00:00']);
    if (input.timeTo) {
      query.whereRaw("s.starts_at < ((?::date + ?::time) AT TIME ZONE 'Asia/Ho_Chi_Minh')",
        [input.date, input.timeTo]);
    } else {
      query.whereRaw("s.starts_at < ((?::date + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh')", [input.date]);
    }
  }
  return query;
}

export function onlyBookableShowtimes(query, currentTime) {
  return query.where({ 's.status': 'on_sale', 'r.is_active': true, 'c.is_active': true, 'm.is_active': true })
    .where('s.starts_at', '>', currentTime);
}

// Lấy một mốc cho cả count/rows; booking gọi sau khi chờ khóa.
export async function readClock(trx, now) {
  const value = now ? await now() : (await trx.raw('SELECT clock_timestamp() AS now')).rows[0].now;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Đồng hồ server không hợp lệ');
  return date;
}
