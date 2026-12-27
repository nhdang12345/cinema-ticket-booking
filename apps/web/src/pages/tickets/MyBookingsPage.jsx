import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataTable } from '@/components/DataTable.jsx';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { ticketsApi } from '@/features/tickets/api.js';
import { CustomerOnly } from '@/features/tickets/CustomerOnly.jsx';
import { QueryError } from '@/features/tickets/Feedback.jsx';
import { BOOKING_STATUS, REFUND_STATUS, formatDateTime, toOptions } from '@/features/tickets/labels.js';
import { SelectField } from '@/features/tickets/SelectField.jsx';
import { StatusBadge } from '@/features/tickets/StatusBadge.jsx';
import { useTableParams } from '@/hooks/useTableParams.js';
import { formatVND } from '@/lib/format.js';
import { queryKeys } from '@/lib/query-keys.js';

const columns = [
  {
    key: 'showtime',
    header: 'Suất chiếu',
    render: ({ showtime }) => (
      <>
        <span className="block font-medium">{showtime.movieTitle}</span>
        <span className="block text-muted-foreground">
          {formatDateTime(showtime.startsAt)} · {showtime.cinemaName}
        </span>
      </>
    ),
  },
  { key: 'bookingCode', header: 'Mã đặt chỗ', className: 'font-mono' },
  { key: 'seatLabels', header: 'Ghế', render: (row) => row.seatLabels.join(', ') },
  { key: 'totalAmount', header: 'Tổng tiền', render: (row) => formatVND(row.totalAmount) },
  {
    key: 'status',
    header: 'Trạng thái',
    render: (row) => (
      <span className="flex flex-wrap gap-1">
        <StatusBadge statuses={BOOKING_STATUS} value={row.status} />
        {row.refundStatus !== 'none' && <StatusBadge statuses={REFUND_STATUS} value={row.refundStatus} />}
      </span>
    ),
  },
  { key: 'createdAt', header: 'Đặt lúc', sortable: true, render: (row) => formatDateTime(row.createdAt) },
  {
    key: 'detail',
    header: 'Chi tiết',
    render: (row) => (
      <Link
        to={`/me/bookings/${row.id}`}
        aria-label={`Xem chi tiết đơn ${row.bookingCode}`}
        className="font-medium underline underline-offset-4"
      >
        Xem
      </Link>
    ),
  },
];

function BookingList() {
  const { user } = useAuth();
  const table = useTableParams({
    allowedFilters: ['status'],
    defaultSort: { key: 'createdAt', dir: 'desc' },
  });
  // Khóa cache theo tài khoản để người đăng nhập sau không thấy đơn của người trước.
  const bookings = useQuery({
    queryKey: queryKeys.bookings.mine({ userId: user.id, ...table.query }),
    queryFn: () => ticketsApi.myBookings(table.query),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  return (
    <div className="space-y-4">
      <SelectField
        label="Trạng thái"
        placeholder="Tất cả trạng thái"
        value={table.filters.status ?? ''}
        onChange={(status) => table.setFilter('status', status)}
        options={toOptions(BOOKING_STATUS)}
      />
      {bookings.isError ? (
        <QueryError query={bookings} />
      ) : (
        <DataTable
          caption="Danh sách đơn đặt vé"
          columns={columns}
          rows={bookings.data?.data ?? []}
          total={bookings.data?.pagination.total ?? 0}
          page={table.page}
          pageSize={table.pageSize}
          sort={table.sort}
          onSortChange={table.setSort}
          onPageChange={table.setPage}
          isLoading={bookings.isPending}
          emptyText="Chưa có đơn đặt vé nào"
        />
      )}
    </div>
  );
}

export default function MyBookingsPage() {
  const { user } = useAuth();
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">Vé của tôi</h1>
      <CustomerOnly>
        <BookingList key={user?.id} />
      </CustomerOnly>
    </section>
  );
}
