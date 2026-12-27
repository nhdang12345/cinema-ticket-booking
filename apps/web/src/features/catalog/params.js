import { z } from 'zod';

export const FORMATS = ['2D', '3D', 'IMAX'];
export const MOVIE_SORTS = [
  ['releaseDate:desc', 'Phim mới nhất'],
  ['releaseDate:asc', 'Phim cũ nhất'],
  ['title:asc', 'Tên phim A–Z'],
  ['title:desc', 'Tên phim Z–A'],
];
export const SHOWTIME_SORTS = [
  ['startsAt:asc', 'Giờ chiếu sớm nhất'],
  ['startsAt:desc', 'Giờ chiếu muộn nhất'],
];

const messages = {
  q: 'Từ khóa tìm kiếm tối đa 100 ký tự.',
  cinemaId: 'Mã rạp trong liên kết không hợp lệ. Hãy chọn lại rạp.',
  genreId: 'Mã thể loại trong liên kết không hợp lệ. Hãy chọn lại thể loại.',
  movieId: 'Mã phim trong liên kết không hợp lệ. Hãy chọn lại phim.',
  date: 'Ngày chiếu không hợp lệ. Hãy nhập ngày từ năm 0001 đến 9999.',
  format: 'Định dạng phải là 2D, 3D hoặc IMAX.',
  timeFrom: 'Giờ bắt đầu phải có dạng HH:mm hợp lệ.',
  timeTo: 'Giờ kết thúc phải có dạng HH:mm hợp lệ.',
  page: 'Số trang phải là số nguyên dương, tối đa 2147483647.',
  pageSize: 'Số kết quả mỗi trang phải là số nguyên từ 1 đến 100.',
  sort: 'Cách sắp xếp trong liên kết không hợp lệ. Hãy chọn lại.',
};

const positiveInteger = (max) => z.string().regex(/^[1-9]\d*$/)
  .transform(Number).pipe(z.number().int().max(max));
const optional = (schema) => z.preprocess((value) => {
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return trimmed === '' ? undefined : trimmed;
}, schema.optional());
const uuid = (field) => optional(z.uuid({ error: messages[field] }));
const date = optional(z.iso.date({ error: messages.date })
  .refine((value) => !value.startsWith('0000-'), { message: messages.date }));
const time = (field) => optional(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, { message: messages[field] }));
const schedule = {
  cinemaId: uuid('cinemaId'), date,
  format: optional(z.enum(FORMATS, { error: messages.format })),
  timeFrom: time('timeFrom'), timeTo: time('timeTo'),
};
const filterFields = {
  movies: {
    ...schedule,
    q: optional(z.string().max(100, { message: messages.q })), genreId: uuid('genreId'),
    sort: z.enum(MOVIE_SORTS.map(([value]) => value), { error: messages.sort }).default('releaseDate:desc'),
  },
  showtimes: {
    ...schedule,
    sort: z.enum(SHOWTIME_SORTS.map(([value]) => value), { error: messages.sort }).default('startsAt:asc'),
  },
};

function validateTimeRange({ date: day, timeFrom, timeTo }, context) {
  if (timeFrom === undefined && timeTo === undefined) {
    return;
  }
  const issue = (field, message) => context.addIssue({ code: 'custom', path: [field], message });
  if (!day) {
    issue('date', 'Khung giờ cần ngày chiếu. Hãy chọn ngày.');
  }
  if (!timeFrom) {
    issue('timeFrom', 'Hãy nhập giờ bắt đầu của khung giờ.');
  }
  if (!timeTo) {
    issue('timeTo', 'Hãy nhập giờ kết thúc của khung giờ.');
  }
  if (timeFrom && timeTo && timeFrom >= timeTo) {
    issue('timeTo', 'Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày.');
  }
}

export const catalogFilterSchemas = {
  movies: z.object(filterFields.movies).superRefine(validateTimeRange),
  showtimes: z.object(filterFields.showtimes).superRefine(validateTimeRange),
};
const schemas = {
  movies: z.object({
    ...filterFields.movies,
    page: positiveInteger(2147483647).prefault('1'), pageSize: positiveInteger(100).prefault('8'),
  }).superRefine(validateTimeRange),
  showtimes: z.object({
    ...filterFields.showtimes, movieId: uuid('movieId'),
    page: positiveInteger(2147483647).prefault('1'), pageSize: positiveInteger(100).prefault('20'),
  }).superRefine(validateTimeRange),
};
const commonKeys = ['cinemaId', 'date', 'format', 'timeFrom', 'timeTo', 'page', 'pageSize', 'sort'];
const keys = {
  movies: [...commonKeys, 'q', 'genreId'],
  showtimes: [...commonKeys, 'movieId'],
};

export function catalogFilterDefaults(kind, values = {}) {
  return Object.fromEntries(Object.keys(filterFields[kind]).map((field) => [field,
    values[field] ?? (field === 'sort' ? (kind === 'movies' ? 'releaseDate:desc' : 'startsAt:asc') : ''),
  ]));
}

export function readCatalogParams(params, kind) {
  const values = {};
  let repeated = false;
  for (const key of keys[kind]) {
    const entries = params.getAll(key);
    if (entries.length > 1) {
      repeated = true;
    }
    const value = entries[0]?.trim();
    if (value) {
      values[key] = value;
    }
  }
  const result = schemas[kind].safeParse(values);
  return {
    values,
    query: !repeated && result.success ? result.data : null,
    error: repeated ? 'Liên kết có bộ lọc bị lặp. Hãy áp dụng lại hoặc đặt lại bộ lọc.'
      : result.success ? null : messages[result.error.issues[0].path[0]],
  };
}

export function catalogSearch(values, kind) {
  const params = new URLSearchParams();
  for (const key of keys[kind]) {
    if (values[key] !== undefined && String(values[key]).trim() !== '') {
      params.set(key, String(values[key]).trim());
    }
  }
  return params;
}

export function movieShowtimesUrl(movieId, filters = {}) {
  const { cinemaId, date: day, format, timeFrom, timeTo } = filters;
  return `/showtimes?${catalogSearch({ movieId, cinemaId, date: day, format, timeFrom, timeTo }, 'showtimes')}`;
}

export function vietnamDate(value = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(value);
}

export function groupShowtimes(rows) {
  const groups = new Map();
  for (const row of rows) {
    const day = vietnamDate(new Date(row.startsAt));
    const key = `${day}:${row.cinemaId}`;
    if (!groups.has(key)) {
      groups.set(key, { key, day, cinema: row.cinema, rows: [] });
    }
    groups.get(key).rows.push(row);
  }
  return [...groups.values()];
}
