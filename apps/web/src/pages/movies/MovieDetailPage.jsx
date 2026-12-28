import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, CalendarDays, Clock3, Play, Ticket } from 'lucide-react';
import { useMovie } from '@/features/catalog/hooks.js';
import { movieIdSchema, movieNotFound } from '@/features/catalog/movie-ssr.js';
import { MoviePoster } from '@/features/catalog/CatalogResults.jsx';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format.js';

export default function MovieDetailPage() {
  const { id } = useParams();
  const valid = movieIdSchema.safeParse(id).success;
  const movie = useMovie(valid ? id : undefined);
  const missing = !valid || movie.data === null || movie.error?.status === 404;
  const title = missing ? movieNotFound : movie.data && `${movie.data.title} | Cinema`;
  useEffect(() => {
    if (title) {
      document.title = title;
      return () => { document.title = 'Đặt vé xem phim'; };
    }
  }, [title]);
  if (missing) {
    return <section className="space-y-4"><h1 className="text-2xl font-semibold">{movieNotFound}</h1><Link to="/movies" className="underline">Về danh sách phim</Link></section>;
  }
  if (movie.isError) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">Không tải được thông tin phim</h1>
        <Button type="button" variant="outline" onClick={() => movie.refetch()} disabled={movie.isFetching}>Thử lại</Button>
        <Link to="/movies" className="block underline">Về danh sách phim</Link>
      </section>
    );
  }
  if (movie.isPending) {
    return <p role="status">Đang tải thông tin phim…</p>;
  }
  const data = movie.data;
  return (
    <section className="space-y-4 pb-6">
      <Link to="/movies" className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary outline-none underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
        <ArrowLeft aria-hidden="true" className="size-4" /> Danh sách phim
      </Link>
      <article className="grid gap-6 rounded-2xl border bg-card p-4 sm:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] sm:gap-8 sm:p-7 lg:gap-12 lg:p-10">
        <div className="mx-auto w-full max-w-44 sm:max-w-none">
          <MoviePoster key={data.id} movie={data} />
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-6 sm:py-3">
          <header className="space-y-4">
            <h1 className="break-words text-3xl leading-tight font-bold tracking-tight sm:text-4xl lg:text-5xl">{data.title}</h1>
            <p className="break-words font-medium text-accent-foreground">{data.genres.map((genre) => genre.name).join(', ')}</p>
            <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <dt><Clock3 aria-hidden="true" className="size-4" /><span className="sr-only">Thời lượng</span></dt>
                <dd>{data.durationMinutes} phút</dd>
              </div>
              <div className="flex items-center gap-1.5">
                <dt className="flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="size-4" /> Khởi chiếu</dt>
                <dd><time dateTime={data.releaseDate} className="tabular-nums">{formatDate(data.releaseDate)}</time></dd>
              </div>
            </dl>
          </header>
          <div className="space-y-2 border-t pt-5">
            <h2 className="text-lg font-semibold">Nội dung phim</h2>
            <p className="max-w-prose whitespace-pre-line break-words leading-relaxed">{data.synopsis}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild className="h-12 px-5">
              <Link to={`/movies/${data.id}/book`}><Ticket aria-hidden="true" /> Đặt vé</Link>
            </Button>
            {data.trailerUrl && <Button asChild variant="outline" className="h-12 px-5">
              <a href={data.trailerUrl} target="_blank" rel="noopener noreferrer"><Play aria-hidden="true" /> Xem trailer</a>
            </Button>}
          </div>
        </div>
      </article>
    </section>
  );
}
