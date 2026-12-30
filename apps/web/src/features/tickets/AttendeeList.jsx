import { DataTable } from '@/components/DataTable.jsx';
import { QueryError } from './Feedback.jsx';
import { TICKET_STATUS, formatDateTime, toOptions } from './labels.js';
import { SelectField } from './SelectField.jsx';
import { StatusBadge } from './StatusBadge.jsx';

const columns = [
  { key: 'seatLabel', header: 'Ghế' },
  { key: 'guestName', header: 'Khách' },
  {
    key: 'status',
    header: 'Trạng thái',
    render: (row) => <StatusBadge statuses={TICKET_STATUS} value={row.status} />,
  },
  {
    key: 'checkedInAt',
    header: 'Soát lúc',
    render: (row) => (row.checkedInAt ? formatDateTime(row.checkedInAt) : 'Chưa có'),
  },
];
// Danh sách không gồm vé đã thu hồi.
const statusOptions = toOptions(TICKET_STATUS).filter((option) => option.value !== 'void');

export function AttendeeList({ query, table }) {
  return (
    <section aria-labelledby="attendees-title" className="space-y-4">
      <h2 id="attendees-title" className="text-lg font-semibold">
        Danh sách khách
      </h2>
      <SelectField
        label="Trạng thái vé"
        placeholder="Tất cả vé"
        value={table.filters.status ?? ''}
        onChange={(status) => table.setFilter('status', status)}
        options={statusOptions}
      />
      {query.isError ? (
        <QueryError query={query} />
      ) : (
        <DataTable
          caption="Danh sách khách của suất chiếu"
          columns={columns}
          rows={query.data?.data ?? []}
          rowKey="ticketId"
          total={query.data?.pagination.total ?? 0}
          page={table.page}
          pageSize={table.pageSize}
          onPageChange={table.setPage}
          isLoading={query.isPending}
          emptyText="Không có vé nào"
        />
      )}
    </section>
  );
}
