import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { CatalogResults, MovieGrid } from '@/features/catalog/CatalogResults.jsx';
import { useQuery } from '@tanstack/react-query';
import { movieCollectionOptions, moviePhase } from '@/features/catalog/browse.js';

export default function HomePage() {
  const movies = useQuery(movieCollectionOptions());
  return (
    <div className="space-y-10 pb-6">
      <h1 className="sr-only">Phim tại Cinema</h1>
      {['now', 'upcoming'].map((view) => {
        const rows = (movies.data ?? []).filter((movie) => moviePhase(movie) === view).slice(0, 4);
        const query = { ...movies, data: movies.data ? { data: rows } : undefined };
        return <section key={view} aria-label={view === 'now' ? 'Phim đang chiếu' : 'Phim sắp chiếu'} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{view === 'now' ? 'Phim đang chiếu' : 'Phim sắp chiếu'}</h2>
          <Link to={`/movies?view=${view}`} className="inline-flex items-center gap-1 py-2 text-sm font-medium text-primary hover:underline">Xem tất cả <ArrowRight className="size-4" aria-hidden="true" /></Link>
        </div>
        <CatalogResults query={query} emptyHelp="Thông tin phim sẽ được cập nhật." emptyText={view === 'now' ? 'Chưa có phim đang chiếu.' : 'Chưa có phim sắp chiếu.'}>
          <MovieGrid movies={rows} headingLevel="h3" />
        </CatalogResults>
      </section>;
      })}
    </div>
  );
}
