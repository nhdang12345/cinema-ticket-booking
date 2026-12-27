import { useEffect, useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api.js';
import { DataTable } from '@/components/DataTable.jsx';
import { ConfirmDialog } from '@/components/ConfirmDialog.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdminList, useAdminMutation } from './queries.js';
import { ResourceEditor } from './ResourceEditor.jsx';

const selectClass = 'h-8 w-full min-w-28 max-w-72 rounded-md border bg-background px-2 text-sm';

export function AdminSections({ label, sections, selected }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-5 border-b">
      {sections.map(({ key, name, to }) => (
        <Link
          key={key}
          to={to}
          aria-current={selected === key ? 'page' : undefined}
          className="border-b-2 border-transparent px-1 py-2 text-sm text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}

export function AdminError({ query }) {
  if (!query.isError) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-sm text-destructive">{query.error.message}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
        Thử lại
      </Button>
    </div>
  );
}

function TableFilter({ filter, value, onChange }) {
  const id = useId();
  if (filter.type === 'search') {
    return (
      <form
        className="max-w-full space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          onChange(new FormData(event.currentTarget).get(filter.name).trim());
        }}
      >
        <Label htmlFor={id}>{filter.label}</Label>
        <div className="flex gap-2">
          <Input key={value} id={id} name={filter.name} type="search" defaultValue={value} maxLength={100} />
          <Button type="submit" variant="outline" size="sm" className="h-8">Lọc</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="max-w-full space-y-1.5">
      <Label htmlFor={id}>{filter.label}</Label>
      {filter.type === 'date' ? (
        <Input id={id} type="date" value={value} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Tất cả</option>
          {filter.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      )}
    </div>
  );
}

export function ResourceTable({
  path, title, singular, columns, filters = [], defaultSort, fixedFilters,
  editor, publicKeys = [], canEdit, extraActions, prepareNew, onEdit, onCreate,
}) {
  const [editing, setEditing] = useState(null);
  const [params] = useSearchParams();
  const { table, result } = useAdminList(
    path, filters, defaultSort, columns.filter((column) => column.sortable).map((column) => column.key),
    fixedFilters,
  );
  const { page, pageSize, setPage } = table;
  const total = result.data?.pagination.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const canAdjustPage = result.isSuccess && !result.isPlaceholderData && page > lastPage;
  useEffect(() => {
    if (canAdjustPage) {
      setPage(lastPage);
    }
  }, [canAdjustPage, lastPage, setPage]);

  const remove = useAdminMutation((id) => api.delete(`${path}/${id}`), {
    publicKeys, success: `Đã xóa ${singular}.`,
  });
  const hasActions = editor || onEdit || extraActions;
  const displayedColumns = hasActions ? [...columns, {
    key: 'actions',
    header: 'Thao tác',
    render: (row) => (
      <div className="flex items-center gap-2">
        {(editor || onEdit) && (canEdit?.(row) ?? true) && (
          <>
            <Button
              type="button" size="sm" variant="outline"
              aria-label={`Sửa ${singular} ${row.name ?? row.title ?? ''}`.trim()}
              onClick={() => onEdit ? onEdit(row) : setEditing(row)}
            >
              Sửa
            </Button>
            <ConfirmDialog
              trigger={<Button type="button" size="sm" variant="ghost" disabled={remove.isPending}>Xóa</Button>}
              title={`Xóa ${singular}?`}
              description={row.name ?? row.title ?? 'Bạn có thể xóa suất chiếu đang ở trạng thái nháp.'}
              confirmText="Xóa"
              destructive
              onConfirm={() => remove.mutate(row.id)}
            />
          </>
        )}
        {extraActions?.(row)}
      </div>
    ),
  }] : columns;
  const startCreate = () => onCreate ? onCreate(table.filters) : setEditing(prepareNew?.(table.filters) ?? {});

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {(editor || onCreate) && (
          <Button type="button" onClick={startCreate} disabled={Boolean(editor?.unavailable)}>
            <Plus aria-hidden="true" /> Thêm {singular}
          </Button>
        )}
      </div>
      {editor?.unavailable && <p role="status" className="text-sm text-muted-foreground">{editor.unavailable}</p>}
      {filters.length > 0 && (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {filters.map((filter) => (
            <TableFilter
              key={filter.name}
              filter={filter}
              value={params.get(filter.name) ?? ''}
              onChange={(value) => table.setFilters({
                [filter.name]: value,
                ...(filter.clears ? { [filter.clears]: undefined } : {}),
              })}
            />
          ))}
        </div>
      )}
      <AdminError query={result} />
      {remove.isError && <p role="alert" className="text-sm text-destructive">{remove.error.message}</p>}
      <div aria-busy={result.isFetching} inert={result.isPlaceholderData || canAdjustPage}>
        <DataTable
          caption={title}
          columns={displayedColumns}
          rows={result.data?.data ?? []}
          total={total}
          page={page}
          pageSize={pageSize}
          sort={table.sort}
          onSortChange={table.setSort}
          onPageChange={setPage}
          isLoading={result.isPending}
          emptyText={result.isError ? 'Không tải được danh sách' : `Chưa có ${singular}`}
        />
      </div>
      {editing && (
        <ResourceEditor
          path={path} singular={singular} record={editing} publicKeys={publicKeys}
          onClose={() => setEditing(null)} {...editor}
        />
      )}
    </section>
  );
}
