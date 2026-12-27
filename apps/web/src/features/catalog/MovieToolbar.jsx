import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { catalogFilterDefaults, catalogFilterSchemas, MOVIE_SORTS } from './params.js';
import { useGenres } from './hooks.js';
import { MovieSearch } from './MovieSearch.jsx';

const selectClass = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';

export function MovieToolbar({ browser }) {
  const genres = useGenres();
  const form = useForm({ values: catalogFilterDefaults('movies', browser.values), resolver: zodResolver(catalogFilterSchemas.movies) });
  const submit = (values) => browser.update({ ...values, page: undefined });
  const autoSubmit = () => { void form.handleSubmit(submit)(); };
  return (
    <form aria-label="Bộ lọc phim" noValidate onSubmit={form.handleSubmit(submit)}
      className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,0.33fr)_minmax(10rem,0.42fr)]">
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <Controller control={form.control} name="q" render={({ field, fieldState }) => (
          <MovieSearch value={field.value} onChange={field.onChange} onBlur={field.onBlur} inputRef={field.ref}
            error={fieldState.error?.message} filters={browser.query} view={browser.view} />
        )} />
      </div>
      <label className="block min-w-0 text-sm font-medium"><span className="mb-2 block">Thể loại</span>
        <Controller control={form.control} name="genreId" render={({ field }) => (
          <select {...field} aria-label="Thể loại" className={selectClass} onChange={(event) => { field.onChange(event); autoSubmit(); }}>
            <option value="">Tất cả thể loại</option>
            {field.value && !genres.data?.some((genre) => genre.id === field.value) && <option value={field.value}>Thể loại đã chọn</option>}
            {(genres.data ?? []).map((genre) => <option key={genre.id} value={genre.id}>{genre.name}</option>)}
          </select>
        )} />
      </label>
      <label className="block min-w-0 text-sm font-medium"><span className="mb-2 block">Sắp xếp</span>
        <select aria-label="Sắp xếp" className={selectClass} {...form.register('sort', { onChange: autoSubmit })}>
          {MOVIE_SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {genres.isError && <p role="alert" className="col-span-full text-sm text-destructive">Không tải được thể loại. <button type="button" className="underline" onClick={() => genres.refetch()}>Thử lại</button></p>}
      {form.formState.errors.genreId && <p role="alert" className="col-span-full text-sm text-destructive">{form.formState.errors.genreId.message}</p>}
    </form>
  );
}

export function MoviePagination({ pagination, onPage }) {
  if (!pagination?.totalPages) {
    return null;
  }
  const { page, totalPages } = pagination;
  const first = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, index) => first + index);
  return <nav aria-label="Phân trang kết quả" className="flex flex-wrap justify-center gap-2 pt-4">
    <Button variant="outline" aria-label="Trang trước" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</Button>
    {pages.map((value) => <Button key={value} variant="outline" aria-current={value === page ? 'page' : undefined}
      aria-label={`Trang ${value}`} className={value === page ? 'border-primary bg-primary/10 text-primary' : ''}
      onClick={() => onPage(value)}>{value}</Button>)}
    <Button variant="outline" aria-label="Trang sau" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>›</Button>
  </nav>;
}
