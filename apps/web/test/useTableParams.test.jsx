import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useTableParams } from '@/hooks/useTableParams.js';

function setup(url, options) {
  const wrapper = ({ children }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
  return renderHook(() => useTableParams(options), { wrapper });
}

describe('useTableParams', () => {
  it('chỉ đưa filter được phép vào query, bỏ tham số lạ trên URL', () => {
    const { result } = setup('/movies?q=phim&utm_source=fb&page=2', { allowedFilters: ['q', 'genreId'] });
    expect(result.current.query).toEqual({ q: 'phim', page: 2, pageSize: 20 });
  });

  it('không khai báo allowedFilters thì không gửi filter nào', () => {
    const { result } = setup('/movies?q=phim');
    expect(result.current.filters).toEqual({});
  });

  it('đọc sort theo định dạng field:dir và dùng sort mặc định', () => {
    expect(setup('/x?sort=title&dir=desc').result.current.query.sort).toBe('title:desc');
    const { result } = setup('/x', { defaultSort: { key: 'releaseDate', dir: 'desc' } });
    expect(result.current.query.sort).toBe('releaseDate:desc');
  });

  it('giới hạn pageSize tối đa 100 và page tối thiểu 1', () => {
    const { result } = setup('/x?pageSize=500&page=-3');
    expect(result.current.pageSize).toBe(100);
    expect(result.current.page).toBe(1);
  });

  it('đổi filter thì quay về trang 1', () => {
    const { result } = setup('/x?page=3', { allowedFilters: ['q'] });
    act(() => result.current.setFilter('q', 'abc'));
    expect(result.current.page).toBe(1);
    expect(result.current.query.q).toBe('abc');
  });
});