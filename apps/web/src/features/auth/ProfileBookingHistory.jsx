import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ticketsApi } from '@/features/tickets/api.js';
import { QueryError } from '@/features/tickets/Feedback.jsx';
import { BOOKING_STATUS, formatDateTime } from '@/features/tickets/labels.js';
import { StatusBadge } from '@/features/tickets/StatusBadge.jsx';
import { queryKeys } from '@/lib/query-keys.js';

const RECENT_BOOKINGS_QUERY = {
  page: 1,
  pageSize: 3,
  sort: 'createdAt:desc',
};

export default function ProfileBookingHistory({ userId }) {
  const bookings = useQuery({
    queryKey: queryKeys.bookings.mine({ userId, ...RECENT_BOOKINGS_QUERY }),
    queryFn: () => ticketsApi.myBookings(RECENT_BOOKINGS_QUERY),
  });

  const rows = bookings.data?.data ?? [];

  return (
    <section aria-labelledby="profile-booking-history">
      <Card>
        <CardHeader>
          <h2 id="profile-booking-history" className="text-lg font-semibold">
            Lịch sử đặt vé
          </h2>
        </CardHeader>

        <CardContent className="space-y-4">
          {bookings.isPending && (
            <p role="status">Đang tải lịch sử đặt vé…</p>
          )}

          {bookings.isError && <QueryError query={bookings} />}

          {bookings.isSuccess && rows.length === 0 && (
            <p className="text-muted-foreground">Bạn chưa đặt vé nào</p>
          )}

          {bookings.isSuccess && rows.length > 0 && (
            <ul className="divide-y">
              {rows.map(({ id, bookingCode, showtime, status }) => (
                <li key={id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/me/bookings/${encodeURIComponent(id)}`}
                      aria-label={`${showtime.movieTitle}, đơn ${bookingCode}`}
                      className="break-words font-medium text-primary hover:underline"
                    >
                      {showtime.movieTitle}
                    </Link>
                    <p className="break-words text-sm text-muted-foreground">
                      {formatDateTime(showtime.startsAt)} · {showtime.cinemaName}
                    </p>
                    <p className="mt-1 font-mono text-xs">{bookingCode}</p>
                  </div>

                  <StatusBadge statuses={BOOKING_STATUS} value={status} />
                </li>
              ))}
            </ul>
          )}

          <Link to="/me/bookings" className="inline-block font-medium text-primary hover:underline">
            Xem tất cả vé
          </Link>
        </CardContent>
      </Card>
    </section>
  );
}
