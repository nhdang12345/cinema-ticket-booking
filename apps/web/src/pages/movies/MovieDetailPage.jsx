import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { Ticket } from 'lucide-react';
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
  return <article className="grid gap-6 sm:grid-cols-[200px_1fr]">
    <div className="mx-auto w-48 sm:w-full"><MoviePoster movie={data} /></div>
    <div className="min-w-0 space-y-4">
      <h1 className="break-words text-2xl font-semibold">{data.title}</h1>
      <p className="text-sm text-muted-foreground">{data.genres.map((genre) => genre.name).join(', ')} · {data.durationMinutes} phút</p>
      <p className="text-sm">Khởi chiếu {formatDate(data.releaseDate)}</p>
      <p className="max-w-prose whitespace-pre-line leading-relaxed">{data.synopsis}</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link to={`/movies/${data.id}/book`}><Ticket aria-hidden="true" />Đặt vé</Link>
        </Button>
        {data.trailerUrl && <Button asChild variant="outline"><a href={data.trailerUrl} target="_blank" rel="noopener noreferrer">Xem trailer</a></Button>}
      </div>
    </div>
  </article>;
}
