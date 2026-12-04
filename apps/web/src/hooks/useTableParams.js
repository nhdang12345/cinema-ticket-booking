import { useSearchParams } from 'react-router';

const MAX_PAGE_SIZE = 100; // khớp giới hạn pageSize ≤ 100 của backend

/**
 * Lưu trạng thái bảng (trang, sắp xếp, bộ lọc) trên URL: F5 hay gửi link vẫn giữ nguyên.
 * `query` là object gửi thẳng lên API: { page, pageSize, sort: 'title:asc', ...filters }.
 * Định dạng `sort` cần khớp hợp đồng API của nhóm (TV3 phụ trách OpenAPI).
 */
export function useTableParams({ defaultPageSize = 20, defaultSort } = {}) {
  const [params, setParams] = useSearchParams();

  const page = Math.max(1, Number(params.get('page')) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Number(params.get('pageSize')) || defaultPageSize);

  const sortKey = params.get('sort') ?? defaultSort?.key;
  const dirParam = params.get('dir');
  const sortDir = dirParam === 'asc' || dirParam === 'desc' ? dirParam : (defaultSort?.dir ?? 'asc');
  const sort = sortKey ? { key: sortKey, dir: sortDir } : undefined;

  const filters = {};
  for (const [key, value] of params) {
    if (!['page', 'pageSize', 'sort', 'dir'].includes(key)) filters[key] = value;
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
    query: { ...filters, page, pageSize, sort: sort ? `${sort.key}:${sort.dir}` : undefined },
  };
}