import { describe, expect, it } from 'vitest';
import { buildDemoCatalog } from '../src/demo-catalog.js';

const now = new Date('2030-01-10T05:30:00Z');

describe('demo catalog data', () => {
  it('có đúng quy mô B2 và đủ ba loại ghế', () => {
    const data = buildDemoCatalog(now);
    for (const [table, count] of Object.entries({
      cinemas: 3, genres: 8, movies: 30, combos: 6, rooms: 6,
      movie_genres: 60, price_rules: 27, room_formats: 12, seats: 480, showtimes: 500,
    })) expect(data[table]).toHaveLength(count);
    for (const room of data.rooms) {
      const seats = data.seats.filter((seat) => seat.room_id === room.id);
      expect(seats).toHaveLength(80);
      expect(new Set(seats.map((seat) => seat.seat_type)))
        .toEqual(new Set(['standard', 'vip', 'double']));
      expect(seats.reduce((sum, seat) => sum + (seat.seat_type === 'double' ? 2 : 1), 0))
        .toBe(85);
    }
  });

  it('ID UUID ổn định, không trùng giữa các entity', () => {
    const first = buildDemoCatalog(now);
    const next = buildDemoCatalog(new Date('2030-02-10T05:30:00Z'));
    const ids = Object.values(first).flat().map((row) => row.id).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12}$/);
    }
    expect(first.showtimes.map((row) => row.id)).toEqual(next.showtimes.map((row) => row.id));
  });

  it('mỗi phòng có nhãn và vị trí ghế duy nhất', () => {
    const { rooms, seats } = buildDemoCatalog(now);
    for (const room of rooms) {
      const rows = seats.filter((seat) => seat.room_id === room.id);
      expect(new Set(rows.map((seat) => seat.label)).size).toBe(rows.length);
      expect(new Set(rows.map((seat) => `${seat.row_index}:${seat.column_index}`)).size)
        .toBe(rows.length);
    }
  });

  it('suất dùng đúng phòng/format và thời lượng phim', () => {
    const data = buildDemoCatalog(now);
    const movies = new Map(data.movies.map((movie) => [movie.id, movie]));
    for (const showtime of data.showtimes) {
      expect(data.room_formats.some((row) => (
        row.room_id === showtime.room_id && row.format === showtime.format
      ))).toBe(true);
      expect(Date.parse(showtime.ends_at) - Date.parse(showtime.starts_at))
        .toBe(movies.get(showtime.movie_id).duration_minutes * 60000);
    }
  });

  it('không trùng lịch cùng phòng, có ít nhất 15 phút dọn phòng', () => {
    const data = buildDemoCatalog(now);
    for (const room of data.rooms) {
      const shows = data.showtimes.filter((show) => show.room_id === room.id)
        .sort((left, right) => Date.parse(left.starts_at) - Date.parse(right.starts_at));
      for (let index = 1; index < shows.length; index++) {
        expect(Date.parse(shows[index].starts_at) - Date.parse(shows[index - 1].ends_at))
          .toBeGreaterThanOrEqual(15 * 60000);
      }
    }
  });

  it('trạng thái đúng thời gian, có draft, mở bán và lịch sử', () => {
    const { showtimes } = buildDemoCatalog(now);
    expect(new Set(showtimes.map((show) => show.status)))
      .toEqual(new Set(['draft', 'on_sale', 'started', 'completed']));
    for (const show of showtimes) {
      if (show.status === 'completed') expect(Date.parse(show.ends_at)).toBeLessThanOrEqual(+now);
      else if (show.status === 'started') {
        expect(Date.parse(show.starts_at)).toBeLessThanOrEqual(+now);
        expect(Date.parse(show.ends_at)).toBeGreaterThan(+now);
      } else expect(Date.parse(show.starts_at)).toBeGreaterThan(+now);
    }
  });

  it('chỉ suất không phải draft có đủ snapshot giá, giá double đã tính cả cặp', () => {
    const data = buildDemoCatalog(now);
    for (const show of data.showtimes) {
      const prices = data.showtime_prices.filter((price) => price.showtime_id === show.id);
      expect(prices).toHaveLength(show.status === 'draft' ? 0 : 3);
      const room = data.rooms.find((row) => row.id === show.room_id);
      for (const price of prices) {
        const rule = data.price_rules.find((row) => (
          row.cinema_id === room.cinema_id && row.format === show.format
          && row.seat_type === price.seat_type
        ));
        expect(price.amount).toBe(rule.amount);
      }
    }
  });

  it('lịch mẫu theo ngày Việt Nam khi UTC đã qua ranh giới ngày địa phương', () => {
    const data = buildDemoCatalog(new Date('2030-01-10T18:00:00Z'));
    // Ngày Việt Nam là 11/01, suất đầu ở 08:00 ngày 09/01, tức 01:00 UTC.
    expect(data.showtimes[0].starts_at).toBe('2030-01-09T01:00:00.000Z');
  });

  it('cùng clock tạo cùng dữ liệu, clock sai bị từ chối', () => {
    expect(buildDemoCatalog(now)).toEqual(buildDemoCatalog(new Date(now)));
    expect(() => buildDemoCatalog(new Date('invalid'))).toThrow();
  });
});
