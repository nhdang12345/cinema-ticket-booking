import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { CatalogResults, MovieGrid, MovieGridSkeleton, MoviePoster } from '@/features/catalog/CatalogResults.jsx';
import { useQuery } from '@tanstack/react-query';
import { movieCollectionOptions, moviePhase } from '@/features/catalog/browse.js';

const STAGE_CLASS = 'cinema-stage grid grid-cols-[minmax(0,1fr)_minmax(4.5rem,32%)] items-center gap-4 rounded-2xl px-4 py-6 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,26%)] sm:gap-10 sm:px-10 sm:py-8';

function HomeSkeleton() {
  return (
    <div className="space-y-5">
      <div aria-hidden="true" className={STAGE_CLASS}>
        <div className="space-y-4">
          <Skeleton className="h-8 w-3/4 bg-white/15 sm:h-12" />
          <Skeleton className="h-4 w-1/2 bg-white/15" />
          <Skeleton className="h-11 w-32 bg-white/15" />
        </div>
        <Skeleton className="mx-auto aspect-[2/3] w-full max-w-48 rounded-lg bg-white/15" />
      </div>
      <MovieGridSkeleton />
    </div>
  );
}

function FeaturedMovie({ movie }) {
  return (
    <article className={STAGE_CLASS}>
      <div className="min-w-0 space-y-3 sm:space-y-4">
        <h3 className="break-words text-2xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">{movie.title}</h3>
        <p className="break-words text-sm text-[var(--cinema-stage-muted)]">
          {movie.genres.map(({ name }) => name).join(', ')} · {movie.durationMinutes} phút
        </p>
        {movie.synopsis && <div className="hidden max-w-lg sm:block">
          <p className="line-clamp-3 leading-relaxed text-[var(--cinema-stage-muted)]">{movie.synopsis}</p>
        </div>}
        <Link to={`/movies/${movie.id}`} aria-label={`Xem chi tiết ${movie.title}`}
          className="group inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--cinema-stage-foreground)] px-3 text-sm font-semibold text-[var(--cinema-stage)] transition-colors hover:bg-[var(--cinema-stage-muted)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:px-4">
          Xem chi tiết <ArrowRight aria-hidden="true" className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
        </Link>
      </div>
      <div className="mx-auto w-full max-w-48">
        <MoviePoster key={movie.id} movie={movie} />
      </div>
    </article>
  );
}

export default function HomePage() {
  const movies = useQuery(movieCollectionOptions());
  return (
    <div className="space-y-10 pb-6 sm:space-y-12">
      <h1 className="sr-only">Phim tại Cinema</h1>
      {['now', 'upcoming'].map((view) => {
        const rows = (movies.data ?? []).filter((movie) => moviePhase(movie) === view).slice(0, view === 'now' ? 5 : 4);
        const [featured, ...remaining] = view === 'now' ? rows : [];
        const title = view === 'now' ? 'Phim đang chiếu' : 'Phim sắp chiếu';
        const query = { ...movies, data: movies.data ? { data: rows } : undefined };
        return (
          <section key={view} aria-label={title} className="space-y-4 sm:space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
              <Link to={`/movies?view=${view}`} className="group inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                Xem tất cả <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>
            <CatalogResults query={query} skeleton={view === 'now' ? <HomeSkeleton /> : <MovieGridSkeleton />} emptyHelp="Thông tin phim sẽ được cập nhật." emptyText={view === 'now' ? 'Chưa có phim đang chiếu.' : 'Chưa có phim sắp chiếu.'}>
              {featured ? (
                <div className="space-y-5">
                  <FeaturedMovie movie={featured} />
                  {remaining.length > 0 && <MovieGrid movies={remaining} headingLevel="h3" priorityFirst />}
                </div>
              ) : <MovieGrid movies={rows} headingLevel="h3" />}
            </CatalogResults>
          </section>
        );
      })}
    </div>
  );
}
