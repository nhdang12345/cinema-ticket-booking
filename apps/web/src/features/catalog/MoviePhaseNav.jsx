import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/utils';

const choices = [
  { view: 'now', label: 'Đang chiếu' },
  { view: 'upcoming', label: 'Sắp chiếu' },
];

export default function MoviePhaseNav() {
  const { pathname, search } = useLocation();
  const onMovieList = pathname === '/movies' || pathname === '/movies/';
  const filters = new URLSearchParams(onMovieList ? search : '');
  const current = onMovieList ? (filters.get('view') === 'upcoming' ? 'upcoming' : 'now') : null;
  filters.delete('page');

  return (
    <div className="flex items-center gap-2 text-sm font-medium">
      <span>Phim</span>
      <div role="group" aria-label="Danh sách phim" className="relative grid grid-cols-2 rounded-full border bg-muted p-1">
        <span aria-hidden="true" className={cn(
          'pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-primary',
          'motion-safe:transition-[transform,opacity] motion-safe:duration-200 motion-safe:ease-out',
          current === 'upcoming' && 'translate-x-full',
          !current && 'opacity-0',
        )} />
        {choices.map(({ view, label }) => {
          const params = new URLSearchParams(filters);
          params.set('view', view);
          const active = current === view;
          return (
            <Link key={view} to={`/movies?${params}`} aria-current={active ? 'page' : undefined}
              className={cn(
                'relative whitespace-nowrap rounded-full px-3.5 py-2 text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                active ? 'text-primary-foreground' : 'text-foreground/80 hover:text-foreground',
              )}>
              {label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
