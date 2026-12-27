import { URL, URLSearchParams } from 'node:url';
import { describe, expect, it } from 'vitest';
import { groupShowtimes, movieShowtimesUrl, readCatalogParams, vietnamDate } from '@/features/catalog/params.js';

const movieId = '11111111-1111-4111-8111-111111111111';
const cinemaId = '22222222-2222-4222-8222-222222222222';
const parse = (search, kind = 'movies') => readCatalogParams(new URLSearchParams(search), kind);

describe('catalog URL contract', () => {
  it('uses numeric defaults and only forwards supported public filters', () => {
    expect(parse('isActive=false&tracking=abc').query).toEqual({ page: 1, pageSize: 8, sort: 'releaseDate:desc' });
    expect(parse('q=ignored&genreId=ignored', 'showtimes').query).toEqual({ page: 1, pageSize: 20, sort: 'startsAt:asc' });
  });

  it('restores valid filters without converting a Vietnam calendar date to UTC', () => {
    expect(parse(`q=%20Trăng%20&cinemaId=${cinemaId}&date=2026-12-20&format=IMAX&timeFrom=18:00&timeTo=22:00&page=2&pageSize=8&sort=title:asc`).query)
      .toEqual({ q: 'Trăng', cinemaId, date: '2026-12-20', format: 'IMAX', timeFrom: '18:00', timeTo: '22:00', page: 2, pageSize: 8, sort: 'title:asc' });
  });

  it.each([
    'date=2026-02-30', 'date=0000-01-01', 'cinemaId=bad', 'genreId=bad', 'format=4DX',
    'page=-1', 'page=1.5', 'page=2147483648', 'pageSize=101', 'pageSize=0', 'sort=price:asc',
    'q=a&q=b', 'page=1&page=2', 'timeFrom=18:00', 'date=2026-12-20&timeFrom=18:00',
    'date=2026-12-20&timeFrom=22:00&timeTo=18:00', 'date=2026-12-20&timeFrom=18:00&timeTo=18:00',
    'date=2026-12-20&timeFrom=18:00&timeTo=24:00', `q=${'a'.repeat(101)}`,
  ])('blocks invalid input before issuing a request: %s', (search) => {
    const result = parse(search);
    expect(result.query).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it('rejects invalid movie IDs and showtime sort independently of movie sort', () => {
    expect(parse('movieId=bad', 'showtimes').query).toBeNull();
    expect(parse('sort=title:asc', 'showtimes').query).toBeNull();
    expect(parse(`movieId=${movieId}&sort=startsAt:desc`, 'showtimes').query.movieId).toBe(movieId);
  });

  it('transfers only compatible schedule filters when selecting a movie', () => {
    const url = new URL(movieShowtimesUrl(movieId, { cinemaId, date: '2026-12-20', q: 'Trăng', genreId: movieId, page: 5, sort: 'title:asc' }), 'http://localhost');
    expect(Object.fromEntries(url.searchParams)).toEqual({ cinemaId, date: '2026-12-20', movieId });
  });

  it('groups showtimes by Vietnam date and cinema across UTC midnight boundaries', () => {
    expect(vietnamDate(new Date('2026-12-10T18:00:00Z'))).toBe('2026-12-11');
    const rows = [
      { id: 'a', startsAt: '2026-12-10T18:00:00Z', cinemaId, cinema: { name: 'Rạp A' } },
      { id: 'b', startsAt: '2026-12-11T08:00:00Z', cinemaId, cinema: { name: 'Rạp A' } },
      { id: 'c', startsAt: '2026-12-11T18:00:00Z', cinemaId, cinema: { name: 'Rạp A' } },
    ];
    const groups = groupShowtimes(rows);
    expect(groups.map((group) => [group.day, group.rows.map((row) => row.id)])).toEqual([
      ['2026-12-11', ['a', 'b']], ['2026-12-12', ['c']],
    ]);
  });
});
