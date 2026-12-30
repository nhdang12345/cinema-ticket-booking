import { useSearchParams } from 'react-router';

const MAX_PAGE_SIZE = 100; // khớp giới hạn pageSize ≤ 100 của backend

/**
 * Lưu trạng thái bảng (trang, sắp xếp, bộ lọc) trên URL: F5 hay gửi link vẫn giữ nguyên.
 *
 * API backend trả 400 nếu query có tham số lạ, nên CHỈ các filter khai báo trong
 * `allowedFilters` mới được đưa vào `query` gửi lên API (tham số khác trên URL bị bỏ qua).
 *
 * Ví dụ trang quản lý phim:
 *   const table = useTableParams({
 *     allowedFilters: ['q', 'genreId', 'isActive'],
 *     defaultSort: { key: 'releaseDate', dir: 'desc' },
 *   });
 *   api.get('/admin/movies', { query: table.query })
 *
 * `defaultSort.key` phải nằm trong danh sách sort mà API cho phép (xem OpenAPI của module).
 */
export function useTableParams({ defaultPageSize = 20, defaultSort, allowedFilters = [] } = {}) {
  const [params, setParams] = useSearchParams();

  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Number(params.get('pageSize')) || defaultPageSize);

  const sortKey = params.get('sort') ?? defaultSort?.key;
  const dirParam = params.get('dir');
  const sortDir = dirParam === 'asc' || dirParam === 'desc' ? dirParam : (defaultSort?.dir ?? 'asc');
  const sort = sortKey ? { key: sortKey, dir: sortDir } : undefined;

  const filters = {};
  for (const key of allowedFilters) {
    const value = params.get(key);
    if (value !== null && value !== '') filters[key] = value;
  }

  function update(patch) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined || value === null || value === '') next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      },
      { replace: true },
    );
  }

  return {
    page,
    pageSize,
    sort,
    filters,
    setPage: (p) => update({ page: p > 1 ? p : undefined }),
    setSort: (s) => update({ sort: s.key, dir: s.dir, page: undefined }),
    setFilter: (key, value) => update({ [key]: value, page: undefined }),
    setFilters: (values) => update({ ...values, page: undefined }),
    query: { ...filters, page, pageSize, sort: sort ? `${sort.key}:${sort.dir}` : undefined },
  };
}
