import { Link } from 'react-router';
import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CatalogFilters } from '@/features/catalog/CatalogFilters.jsx';
import { CatalogResults, Pagination } from '@/features/catalog/CatalogResults.jsx';
import { useCatalogList, useCatalogParams } from '@/features/catalog/hooks.js';
import { groupShowtimes, hasShowtimeSearch } from '@/features/catalog/params.js';
import { formatDate, formatTime } from '@/lib/format.js';

function ShowtimeGroup({ group }) {
  return (
    <section aria-label={`${group.cinema.name} ${group.day}`} className="rounded-xl border bg-card">
      <div className="rounded-t-xl border-b bg-muted/60 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="min-w-0 break-words text-lg font-semibold">{group.cinema.name}</h2>
          <time dateTime={group.day} className="text-sm font-medium text-accent-foreground tabular-nums">{formatDate(`${group.day}T00:00:00+07:00`)}</time>
        </div>
        <p className="mt-1 flex items-start gap-1.5 break-words text-sm text-muted-foreground">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {group.cinema.address}, {group.cinema.city}
        </p>
      </div>
      <ul className="divide-y px-4 sm:px-5">
        {group.rows.map((row) => (
          <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:gap-6">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <h3 className="break-words font-semibold">{row.movie.title}</h3>
              <p className="mt-1 break-words text-sm text-muted-foreground">{row.movie.durationMinutes} phút · {row.room.name}</p>
            </div>
            <span className="hidden w-fit rounded-md bg-accent px-2.5 py-1 text-sm font-medium text-accent-foreground sm:inline">{row.format}</span>
            <div className="min-w-0 tabular-nums sm:text-right">
              <p className="flex flex-wrap items-center gap-x-2 text-xl font-semibold sm:justify-end">
                <time dateTime={row.startsAt}>{formatTime(row.startsAt)}</time>
                <span className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground sm:hidden">{row.format}</span>
              </p>
              <p className="text-sm text-muted-foreground">Kết thúc {formatTime(row.endsAt)}</p>
            </div>
            <Button asChild className="h-11 px-3.5">
              <Link to={`/booking/${row.id}`} aria-label={`Đặt vé ${row.movie.title}, ${formatTime(row.startsAt)}, ${row.room.name}`}>
                <Ticket aria-hidden="true" /> Đặt vé
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ShowtimesPage() {
  const params = useCatalogParams('showtimes');
  const searched = hasShowtimeSearch(params.query);
  const showtimes = useCatalogList('showtimes', searched ? params.query : null);
  const groups = groupShowtimes(showtimes.data?.data ?? []);
  return (
    <section className="space-y-6 pb-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Lịch chiếu</h1>
        <p className="text-muted-foreground">Tìm các suất còn mở bán theo phim, rạp hoặc ngày chiếu.</p>
      </header>
      <CatalogFilters params={params} />
      {params.error && <p role="alert" className="text-destructive">{params.error}</p>}
      {!params.error && !searched && (
        <div className="flex items-start gap-3 rounded-xl border bg-card px-5 py-6">
          <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="space-y-1">
            <h2 className="font-semibold">Chọn thông tin để xem lịch chiếu</h2>
            <p className="text-sm text-muted-foreground">Chọn phim, rạp, ngày hoặc định dạng, rồi nhấn Tìm kiếm.</p>
          </div>
        </div>
      )}
      {searched && (
        <div className="space-y-3">
          {showtimes.data && <p role="status" className="text-sm text-muted-foreground">
            {showtimes.isFetching ? 'Đang cập nhật lịch chiếu…' : `${showtimes.data.pagination.total} suất chiếu`}
          </p>}
          <div className="space-y-5" inert={showtimes.isPlaceholderData || undefined}>
            <CatalogResults query={showtimes} emptyText="Chưa có suất chiếu phù hợp." onReset={params.reset}>
              <div className="space-y-5">
                {groups.map((group) => <ShowtimeGroup key={group.key} group={group} />)}
              </div>
            </CatalogResults>
            <Pagination pagination={showtimes.data?.pagination} onPage={params.setPage} />
          </div>
        </div>
      )}
      <Link to="/movies" className="inline-flex min-h-11 items-center rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">Khám phá thêm phim</Link>
    </section>
  );
}
