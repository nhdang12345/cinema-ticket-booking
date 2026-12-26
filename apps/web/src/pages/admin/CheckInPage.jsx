import { useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { ticketsApi } from '@/features/tickets/api.js';
import { AttendeeList } from '@/features/tickets/AttendeeList.jsx';
import { CheckInForm } from '@/features/tickets/CheckInForm.jsx';
import { PageLoading, QueryError } from '@/features/tickets/Feedback.jsx';
import { formatDateTime } from '@/features/tickets/labels.js';
import { SelectField } from '@/features/tickets/SelectField.jsx';
import { useTableParams } from '@/hooks/useTableParams.js';

const CHECK_IN_ROLES = ['staff', 'manager', 'admin'];

function ShowtimeCheckIn({ showtimeId, table, busy, onBusyChange }) {
  const queryClient = useQueryClient();
  const attendeesKey = ['check-in', 'attendees', showtimeId];
  const query = { page: table.page, pageSize: table.pageSize, status: table.filters.status };
  const attendees = useQuery({
    queryKey: [...attendeesKey, query],
    queryFn: () => ticketsApi.attendees(showtimeId, query),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  return (
    <>
      <CheckInForm
        showtimeId={showtimeId}
        busy={busy}
        onBusyChange={onBusyChange}
        onSettled={() => queryClient.invalidateQueries({ queryKey: attendeesKey })}
      />
      <AttendeeList query={attendees} table={table} />
    </>
  );
}

function CheckIn({ userId }) {
  const [busy, setBusy] = useState(false);
  const table = useTableParams({ allowedFilters: ['showtimeId', 'status'] });
  const showtimes = useQuery({
    queryKey: ['check-in', 'showtimes', userId],
    queryFn: ticketsApi.checkInShowtimes,
    staleTime: 0,
    refetchInterval: 60_000, // suất mới tới giờ soát vé tự xuất hiện
  });

  if (showtimes.isPending) return <PageLoading />;
  if (!showtimes.data) return <QueryError query={showtimes} />;
  if (showtimes.data.length === 0) return <p>Hiện không có suất chiếu nào trong giờ soát vé.</p>;

  const selected = showtimes.data.find((showtime) => showtime.id === table.filters.showtimeId);
  return (
    <>
      {/* Khóa khi đang soát để kết quả luôn thuộc đúng suất đang chọn */}
      <SelectField
        label="Suất chiếu"
        placeholder="Chọn suất chiếu"
        value={selected?.id ?? ''}
        onChange={(id) => table.setFilter('showtimeId', id)}
        options={showtimes.data.map((showtime) => ({
          value: showtime.id,
          label: `${formatDateTime(showtime.startsAt)} · ${showtime.movieTitle} · ${showtime.roomName} · ${showtime.cinemaName}`,
        }))}
        disabled={busy}
      />
      {selected ? (
        <ShowtimeCheckIn
          key={selected.id}
          showtimeId={selected.id}
          table={table}
          busy={busy}
          onBusyChange={setBusy}
        />
      ) : (
        <p className="text-muted-foreground">Chọn suất chiếu để bắt đầu soát vé.</p>
      )}
    </>
  );
}

export default function CheckInPage() {
  const { user, isInitializing } = useAuth();

  let content = <p role="alert">Bạn không có quyền soát vé.</p>;
  if (isInitializing) content = <PageLoading />;
  else if (CHECK_IN_ROLES.includes(user?.role)) content = <CheckIn key={user.id} userId={user.id} />;

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">Soát vé</h1>
      {content}
    </section>
  );
}
