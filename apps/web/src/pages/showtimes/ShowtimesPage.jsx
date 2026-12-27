import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { CatalogFilters } from '@/features/catalog/CatalogFilters.jsx';
import { CatalogResults, Pagination } from '@/features/catalog/CatalogResults.jsx';
import { MovieFinder } from '@/features/catalog/MovieSearch.jsx';
import { useCatalogList, useCatalogParams, useMovie } from '@/features/catalog/hooks.js';
import { groupShowtimes } from '@/features/catalog/params.js';
import { formatDate, formatTime } from '@/lib/format.js';

export default function ShowtimesPage() {
  const params = useCatalogParams('showtimes');
  const showtimes = useCatalogList('showtimes', params.query);
  const movie = useMovie(params.query?.movieId);
  const groups = groupShowtimes(showtimes.data?.data ?? []);
  return (
    <section className="space-y-6 pb-6">
      <header className="grid items-end gap-5 md:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-3xl font-bold tracking-tight">Lịch chiếu</h1>
            {showtimes.data && showtimes.isFetching && <p role="status" className="text-sm text-muted-foreground">Đang cập nhật lịch chiếu…</p>}
          </div>
          <p className="mt-2 text-muted-foreground">Các suất còn mở bán, theo giờ Việt Nam.</p>
        </div>
        <MovieFinder filters={params.query ?? {}} />
      </header>
      {params.values.movieId && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3">
        <p className="min-w-0 break-words text-sm">Phim: <strong>{movie.data?.title ?? (movie.isError ? 'Chưa tải được tên phim' : 'Phim đã chọn')}</strong></p>
        <Button variant="ghost" className="h-11" onClick={() => params.apply({ ...params.values, movieId: undefined, page: undefined })}>Bỏ chọn phim</Button>
      </div>}
      <CatalogFilters kind="showtimes" params={params} />
      {params.error ? <p role="alert" className="text-destructive">{params.error}</p> : <div className="space-y-6" inert={showtimes.isPlaceholderData || undefined}>
        <CatalogResults query={showtimes} emptyText="Chưa có suất chiếu phù hợp." onReset={params.reset}>
          <div className="space-y-8">
            {groups.map((group) => (
              <section key={group.key} aria-label={`${group.cinema.name} ${group.day}`}>
                <div className="mb-3 border-b pb-3">
                  <h2 className="break-words text-lg font-semibold">{group.cinema.name} · {formatDate(`${group.day}T00:00:00+07:00`)}</h2>
                  <p className="mt-1 break-words text-sm text-muted-foreground">{group.cinema.address}, {group.cinema.city}</p>
                </div>
                <ul className="divide-y">
                  {group.rows.map((row) => (
                    <li key={row.id} className="grid items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:gap-6">
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold">{row.movie.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">{row.movie.durationMinutes} phút · {row.room.name}</p>
                      </div>
                      <span className="w-fit rounded-md border px-2 py-1 text-sm font-medium">{row.format}</span>
                      <div className="tabular-nums sm:text-right">
                        <p className="text-lg font-semibold"><time dateTime={row.startsAt}>{formatTime(row.startsAt)}</time></p>
                        <p className="text-sm text-muted-foreground">Kết thúc {formatTime(row.endsAt)}</p>
                      </div>
                      <Button asChild className="w-fit">
                        <Link to={`/booking/${row.id}`} aria-label={`Đặt vé ${row.movie.title}, ${formatTime(row.startsAt)}, ${row.room.name}`}>Đặt vé</Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </CatalogResults>
        <Pagination pagination={showtimes.data?.pagination} onPage={params.setPage} />
      </div>}
      <Link to="/movies" className="inline-block py-2 text-sm font-medium underline underline-offset-4">Khám phá thêm phim</Link>
    </section>
  );
}
