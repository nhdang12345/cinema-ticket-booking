import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/**
 * Bảng dữ liệu có sắp xếp và phân trang PHÍA SERVER (component "controlled").
 *
 * columns: [{ key, header, sortable?, className?, render?: (row) => ReactNode }]
 * sort:    { key, dir: 'asc' | 'desc' } | undefined
 *
 * Ví dụ dùng cùng useTableParams + TanStack Query:
 *   const table = useTableParams({ defaultSort: { key: 'releaseDate', dir: 'desc' } });
 *   const { data, isPending } = useQuery({
 *     queryKey: queryKeys.movies.list(table.query),
 *     queryFn: () => api.get('/movies', { query: table.query }),
 *     placeholderData: keepPreviousData,
 *   });
 *   <DataTable columns={columns} rows={data?.data ?? []} total={data?.pagination?.total ?? 0}
 *     page={table.page} pageSize={table.pageSize} sort={table.sort}
 *     onSortChange={table.setSort} onPageChange={table.setPage} isLoading={isPending} />
 */
export function DataTable({
  columns,
  rows,
  rowKey = 'id',
  total = 0,
  page = 1,
  pageSize = 20,
  sort,
  onSortChange,
  onPageChange,
  isLoading = false,
  emptyText = 'Không có dữ liệu',
  caption,
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function toggleSort(key) {
    if (!onSortChange) return;
    const dir = sort?.key === key && sort.dir === 'asc' ? 'desc' : 'asc';
    onSortChange({ key, dir });
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-md border bg-background">
        <Table label={caption}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <TableHeader>
            <TableRow>
              {columns.map((col) => {
                const active = sort?.key === col.key;
                const ariaSort = active
                  ? sort.dir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : col.sortable
                    ? 'none'
                    : undefined;
                return (
                  <TableHead key={col.key} aria-sort={ariaSort} className={col.className}>
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 font-medium hover:underline"
                      >
                        {col.header}
                        <span aria-hidden="true">
                          {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
                        </span>
                      </button>
                    ) : (
                      col.header
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>

          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={`skeleton-${i}`}>
                  {columns.map((col) => (
                    <TableCell key={col.key}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  {emptyText}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row[rowKey]}>
                  {columns.map((col) => (
                    <TableCell key={col.key} className={col.className}>
                      {col.render ? col.render(row) : row[col.key]}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <nav aria-label="Phân trang" className="flex items-center justify-between gap-2 text-sm">
        <p aria-live="polite">
          Trang {page}/{totalPages} · {total} kết quả
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || isLoading}
            onClick={() => onPageChange?.(page - 1)}
          >
            Trang trước
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || isLoading}
            onClick={() => onPageChange?.(page + 1)}
          >
            Trang sau
          </Button>
        </div>
      </nav>
    </div>
  );
}
