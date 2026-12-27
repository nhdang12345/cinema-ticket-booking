import { useId } from 'react';
import { FormProvider, useController, useForm, useFormContext } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/FormField.jsx';
import { useCinemas, useGenres } from './hooks.js';
import {
  catalogFilterDefaults, catalogFilterSchemas, catalogSearch, FORMATS,
  MOVIE_SORTS, readCatalogParams, SHOWTIME_SORTS,
} from './params.js';
import { MovieSearch } from './MovieSearch.jsx';

const selectClass = 'h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50';

function SelectField({ label, name, options, allLabel, disabled, wide = false }) {
  const id = useId();
  const { control } = useFormContext();
  const { field, fieldState } = useController({ name, control });
  return (
    <div className={`min-w-0 ${wide ? 'col-span-2 lg:col-span-1' : ''}`}>
      <FormField id={id} label={label} error={fieldState.error?.message}>
        <select {...field} id={id} disabled={disabled} className={selectClass}
          aria-invalid={fieldState.invalid || undefined}
          aria-describedby={fieldState.error ? `${id}-error` : undefined}>
          {allLabel && <option value="">{allLabel}</option>}
          {field.value && !options.some(([key]) => key === field.value) && <option value={field.value}>Lựa chọn từ liên kết</option>}
          {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </FormField>
    </div>
  );
}

function DateField({ label, name, type = 'date' }) {
  const { register, formState: { errors } } = useFormContext();
  return (
    <div className="min-w-0">
      <FormField {...register(name)} label={label} type={type} error={errors[name]?.message} className="h-11 min-w-0"
        min={type === 'date' ? '0001-01-01' : undefined}
        max={type === 'date' ? '9999-12-31' : undefined} />
    </div>
  );
}

function SearchField({ filters }) {
  const { control } = useFormContext();
  const { field, fieldState } = useController({ name: 'q', control });
  return <MovieSearch value={field.value} onChange={field.onChange} onBlur={field.onBlur}
    inputRef={field.ref} error={fieldState.error?.message} filters={filters} />;
}

export function CatalogFilters({ kind, params }) {
  const isMovies = kind === 'movies';
  const cinemas = useCinemas();
  const genres = useGenres(isMovies);
  const form = useForm({
    values: catalogFilterDefaults(kind, params.values),
    resolver: zodResolver(catalogFilterSchemas[kind]),
  });
  const id = useId();

  function submit(values) {
    const next = { ...params.values, ...values, page: undefined };
    const parsed = readCatalogParams(catalogSearch(next, kind), kind);
    if (parsed.error) {
      form.setError('root', { message: parsed.error });
      return;
    }
    params.apply(next);
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit(submit)} aria-label={isMovies ? 'Bộ lọc phim' : 'Bộ lọc lịch chiếu'}
        aria-describedby={`${id}-help`} className="space-y-4 rounded-xl border bg-muted/30 p-4 sm:p-5">
        <div className={`grid min-w-0 grid-cols-2 gap-4 ${isMovies ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          {isMovies && <div className="col-span-2">
            <SearchField filters={params.query ?? {}} />
          </div>}
          <SelectField label="Rạp chiếu" name="cinemaId"
            options={(cinemas.data ?? []).map((row) => [row.id, row.name])}
            allLabel={cinemas.isPending ? 'Đang tải rạp…' : 'Tất cả rạp'} disabled={cinemas.isPending} />
          {isMovies && <SelectField label="Thể loại" name="genreId"
            options={(genres.data ?? []).map((row) => [row.id, row.name])}
            allLabel={genres.isPending ? 'Đang tải thể loại…' : 'Tất cả thể loại'} disabled={genres.isPending} />}
          <DateField label="Ngày chiếu" name="date" />
          <SelectField label="Định dạng" name="format"
            options={FORMATS.map((format) => [format, format])} allLabel="Tất cả định dạng" />
          <DateField label="Từ giờ" name="timeFrom" type="time" />
          <DateField label="Đến trước giờ" name="timeTo" type="time" />
          <SelectField label="Sắp xếp" name="sort" wide options={isMovies ? MOVIE_SORTS : SHOWTIME_SORTS} />
        </div>
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          Giờ Việt Nam. Để lọc khung giờ, chọn ngày và nhập đủ hai mốc giờ trong cùng ngày.
        </p>
        {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
        {(cinemas.isError || (isMovies && genres.isError)) && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            <span>Không tải được một số lựa chọn bộ lọc.</span>
            <Button type="button" variant="outline" onClick={() => {
              if (cinemas.isError) {
                cinemas.refetch();
              }
              if (isMovies && genres.isError) {
                genres.refetch();
              }
            }}>Tải lại lựa chọn</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-11 px-5">Áp dụng bộ lọc</Button>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => {
            form.reset(catalogFilterDefaults(kind));
            params.reset();
          }}>Đặt lại</Button>
        </div>
      </form>
    </FormProvider>
  );
}
