import { Button } from '@/components/ui/button';
import { CatalogResults, MovieCatalogGrid } from '@/features/catalog/CatalogResults.jsx';
import { MovieToolbar, MoviePagination } from '@/features/catalog/MovieToolbar.jsx';
import { useMovieBrowser } from '@/features/catalog/browse.js';

export default function MovieListPage() {
  const params = useMovieBrowser();
  const movies = params.queryResult;
  return (
    <section className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{params.view === 'upcoming' ? 'Phim sắp chiếu' : 'Phim đang chiếu'}</h1>
        {movies.data && movies.isFetching && <p role="status" className="text-sm text-muted-foreground">Đang cập nhật phim…</p>}
      </div>
      <MovieToolbar browser={params} />
      {params.error ? <div className="space-y-2">
        <p role="alert" className="text-destructive">{params.error}</p>
        <Button variant="outline" onClick={params.reset}>Xóa bộ lọc</Button>
      </div> : <div className="space-y-6" inert={movies.isPlaceholderData || undefined}>
        <CatalogResults query={movies} emptyText="Chưa tìm thấy phim phù hợp." emptyHelp="Thử đổi thể loại hoặc từ khóa tìm kiếm." onReset={params.reset}>
          <MovieCatalogGrid movies={movies.data?.data ?? []} />
        </CatalogResults>
        <MoviePagination pagination={movies.data?.pagination} onPage={(page) => params.update({ page })} />
      </div>}
    </section>
  );
}
