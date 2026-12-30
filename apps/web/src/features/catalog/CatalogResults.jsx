import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight, Film } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format.js';
import { moviePhase } from './browse.js';

export function CatalogResults({ query, emptyText, emptyHelp = 'Thử đổi ngày, rạp hoặc bớt bộ lọc để xem thêm kết quả.', onReset, skeleton, children }) {
  if (query.isPending) {
    if (skeleton) {
      return <div><p role="status" className="sr-only">Đang tải kết quả…</p>{skeleton}</div>;
    }
    return <p role="status" className="py-12 text-center text-muted-foreground">Đang tải kết quả…</p>;
  }
  const error = query.isError && (
      <div role="alert" className="space-y-3 rounded-lg border p-6">
        <p>Không tải được dữ liệu. Vui lòng kiểm tra kết nối và thử lại.</p>
        <Button variant="outline" className="h-11" onClick={() => query.refetch()}>Thử lại</Button>
      </div>
  );
  if (!query.data) {
    return error;
  }
  if (query.data.data.length === 0) {
    return (
      error || <div role="status" className="space-y-3 rounded-lg border border-dashed px-6 py-12 text-center">
        <p className="font-medium">{emptyText}</p>
        <p className="text-sm text-muted-foreground">{emptyHelp}</p>
        {onReset && <Button variant="outline" className="h-11" onClick={onReset}>Xóa bộ lọc</Button>}
      </div>
    );
  }
  return <div className="space-y-3" aria-busy={query.isFetching}>{error}{children}</div>;
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.totalPages === 0) {
    return null;
  }
  const { page, totalPages, total } = pagination;
  return (
    <nav aria-label="Phân trang kết quả" className="flex flex-wrap items-center justify-between gap-4 border-t pt-5">
      <p role="status" className="text-sm text-muted-foreground">{total} kết quả · Trang {page} / {totalPages}</p>
      <div className="flex gap-2">
        {page > totalPages ? <Button variant="outline" className="h-11" onClick={() => onPage(1)}>Về trang đầu</Button> : <>
          <Button variant="outline" className="h-11" disabled={page <= 1} onClick={() => onPage(page - 1)}>Trang trước</Button>
          <Button variant="outline" className="h-11" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Trang sau</Button>
        </>}
      </div>
    </nav>
  );
}

export function MoviePoster({ movie, priority = false }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative flex aspect-[2/3] items-center justify-center overflow-hidden rounded-lg bg-linear-to-br from-accent to-muted">
      <Film aria-hidden={!failed} role={failed ? 'img' : undefined}
        aria-label={failed ? `Chưa có poster ${movie.title}` : undefined} className="size-8 max-w-[35%] text-accent-foreground/70" />
      {!failed && (
        <img src={movie.posterUrl} alt={`Poster ${movie.title}`} width="400" height="600"
          loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined}
          className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.025]"
          onError={() => setFailed(true)} />
      )}
      {movie.ageRating && <span className="absolute left-2 top-2 rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">{movie.ageRating}</span>}
    </div>
  );
}

// priorityFirst: poster đầu tiên của lưới là phần tử LCP của trang chủ nên tải ngay, không lazy.
export function MovieGrid({ movies, headingLevel = 'h2', priorityFirst = false }) {
  const Heading = headingLevel;
  return (
    <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
      {movies.map((movie, index) => (
        <li key={movie.id} className="min-w-0">
          <Link to={`/movies/${movie.id}`} className="group block h-full rounded-xl border bg-card p-2.5 outline-none transition-colors hover:border-primary/55 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:p-3">
            <MoviePoster movie={movie} priority={priorityFirst && index === 0} />
            <Heading title={movie.title} className="mt-3 truncate font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{movie.title}</Heading>
            <p title={movie.genres.map((genre) => genre.name).join(', ')} className="mt-1 truncate text-sm text-muted-foreground">{movie.genres.map((genre) => genre.name).join(', ')} · {movie.durationMinutes} phút</p>
            {moviePhase(movie) === 'upcoming' && <p className="mt-1 text-sm text-muted-foreground">Khởi chiếu <time dateTime={movie.releaseDate}>{formatDate(movie.releaseDate).slice(0, 5)}</time></p>}
            <span className="mt-2 inline-flex min-h-7 items-center gap-1 text-sm font-medium text-primary">
              Xem chi tiết <ArrowUpRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Giữ đúng kích thước của MovieGrid để trang không bị nhảy bố cục khi dữ liệu về.
export function MovieGridSkeleton({ count = 4 }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-xl border bg-card p-2.5 sm:p-3">
          <Skeleton className="aspect-[2/3] rounded-lg" />
          <Skeleton className="mt-3 h-[1.375rem]" />
          <Skeleton className="mt-1 h-5 w-2/3" />
          <Skeleton className="mt-2 h-7 w-1/2" />
        </div>
      ))}
    </div>
  );
}

function MovieCatalogCard({ movie }) {
  return (
    <Link to={`/movies/${movie.id}`}
      className="group grid h-full grid-cols-[clamp(4.75rem,23vw,8.5rem)_minmax(0,1fr)] items-start gap-3 rounded-xl border bg-card p-3 outline-none transition-colors hover:border-primary/55 hover:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:gap-4 sm:p-4">
      <MoviePoster movie={movie} />
      <div className="min-w-0 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 break-words text-base font-semibold leading-snug group-hover:underline sm:text-lg">{movie.title}</h2>
          <ArrowUpRight aria-hidden="true" className="mt-0.5 hidden size-4 shrink-0 text-primary sm:block motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
        </div>
        <p className="break-words text-sm text-muted-foreground">
          {[movie.genres.map((genre) => genre.name).join(', '), `${movie.durationMinutes} phút`].filter(Boolean).join(' · ')}
        </p>
        <p className="text-sm text-muted-foreground">
          Khởi chiếu <time dateTime={movie.releaseDate} className="tabular-nums">{formatDate(movie.releaseDate)}</time>
        </p>
        <p className="line-clamp-3 min-h-[3lh] break-words text-sm leading-relaxed">{movie.synopsis}</p>
      </div>
    </Link>
  );
}

export function MovieCatalogGrid({ movies }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {movies.map((movie) => (
        <li key={movie.id} className="min-w-0">
          <MovieCatalogCard movie={movie} />
        </li>
      ))}
    </ul>
  );
}
