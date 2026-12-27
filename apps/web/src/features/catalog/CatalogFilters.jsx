import { useId, useState } from 'react';
import { FormProvider, useController, useForm, useFormContext, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/FormField.jsx';
import { useCinemas, useMovie } from './hooks.js';
import {
  catalogFilterDefaults, catalogFilterSchemas, catalogSearch, FORMATS, hasShowtimeSearch,
  readCatalogParams, SHOWTIME_SORTS,
} from './params.js';
import { MovieSearch } from './MovieSearch.jsx';

const defaultValues = (values) => ({
  ...catalogFilterDefaults('showtimes', values),
  q: '',
  movieId: values?.movieId ?? '',
});

function SelectField({ label, name, options, placeholder, disabled, className = 'min-w-0' }) {
  const id = useId();
  const { control } = useFormContext();
  const { field, fieldState } = useController({ name, control });
  return (
    <div className={className}>
      <FormField id={id} label={label} error={fieldState.error?.message}>
        <select {...field} id={id} disabled={disabled} className="catalog-control disabled:opacity-60"
          aria-invalid={fieldState.invalid || undefined}
          aria-describedby={fieldState.error ? `${id}-error` : undefined}>
          {placeholder && <option value="">{placeholder}</option>}
          {field.value && !options.some(([key]) => key === field.value) && <option value={field.value}>Lựa chọn từ liên kết</option>}
          {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </FormField>
    </div>
  );
}

function DateField({ label, name, type = 'date', className = 'min-w-0' }) {
  const { register, formState: { errors } } = useFormContext();
  return (
    <div className={className}>
      <FormField {...register(name)} label={label} type={type} error={errors[name]?.message} className="catalog-control h-11 bg-card"
        min={type === 'date' ? '0001-01-01' : undefined}
        max={type === 'date' ? '9999-12-31' : undefined} />
    </div>
  );
}

function SearchField() {
  const { control, setValue, clearErrors } = useFormContext();
  const { field, fieldState } = useController({ name: 'q', control });
  const movieId = useWatch({ name: 'movieId', control });
  const [picked, setPicked] = useState(null);
  const selected = picked?.id === movieId ? picked : null;
  const movie = useMovie(!selected && movieId ? movieId : undefined);

  function selectMovie(item) {
    setPicked(item);
    setValue('movieId', item.id, { shouldDirty: true });
    setValue('q', '');
    clearErrors(['q', 'movieId']);
  }

  return (
    <div className="col-span-2 min-w-0 space-y-2">
      <MovieSearch value={field.value} onChange={(value) => { field.onChange(value); clearErrors('q'); }}
        onBlur={field.onBlur} inputRef={field.ref} error={fieldState.error?.message} onSelect={selectMovie} />
      {movieId && (
        <div className="inline-flex max-w-full items-center gap-2 rounded-lg border bg-accent px-2.5 text-sm text-accent-foreground">
          <span className="break-words py-1.5">{selected?.title ?? movie.data?.title ?? 'Phim đã chọn'}</span>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Bỏ chọn phim" onClick={() => {
            setValue('movieId', '', { shouldDirty: true });
            setValue('q', '');
          }}>
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function CatalogFilters({ params }) {
  const cinemas = useCinemas();
  const form = useForm({
    values: defaultValues(params.values),
    resolver: zodResolver(catalogFilterSchemas.showtimes),
  });
  const id = useId();

  function submit({ q, ...values }) {
    if (q) {
      form.setError('q', { message: 'Chọn phim trong danh sách gợi ý để tìm theo tên.' }, { shouldFocus: true });
      return;
    }
    const next = { ...params.values, ...values, page: undefined };
    const parsed = readCatalogParams(catalogSearch(next, 'showtimes'), 'showtimes');
    if (parsed.error) {
      form.setError('root', { message: parsed.error });
      return;
    }
    if (hasShowtimeSearch(parsed.query)) {
      params.apply(next);
    } else {
      params.reset();
    }
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit(submit)} aria-label="Bộ lọc lịch chiếu"
        aria-describedby={`${id}-help`} className="catalog-toolbar space-y-4">
        <div className="grid min-w-0 grid-cols-2 gap-4 lg:grid-cols-4">
          <SearchField />
          <SelectField label="Rạp chiếu" name="cinemaId" className="col-span-2 min-w-0 sm:col-span-1"
            options={(cinemas.data ?? []).map((row) => [row.id, row.name])}
            placeholder={cinemas.isPending ? 'Đang tải rạp…' : 'Chọn rạp'} disabled={cinemas.isPending} />
          <DateField label="Ngày chiếu" name="date" className="col-span-2 min-w-0 sm:col-span-1" />
          <SelectField label="Định dạng" name="format"
            options={FORMATS.map((format) => [format, format])} placeholder="Tất cả" />
          <SelectField label="Sắp xếp" name="sort" options={SHOWTIME_SORTS} />
          <DateField label="Từ giờ" name="timeFrom" type="time" />
          <DateField label="Đến trước giờ" name="timeTo" type="time" />
        </div>
        <p id={`${id}-help`} className="text-sm text-muted-foreground">
          Giờ Việt Nam. Để lọc khung giờ, chọn ngày và nhập đủ hai mốc giờ trong cùng ngày.
        </p>
        {form.formState.errors.root && <p role="alert" className="text-sm text-destructive">{form.formState.errors.root.message}</p>}
        {cinemas.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
            <span>Không tải được một số lựa chọn bộ lọc.</span>
            <Button type="button" variant="outline" onClick={() => cinemas.refetch()}>Tải lại lựa chọn</Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-11 px-5"><Search aria-hidden="true" /> Tìm kiếm</Button>
          <Button type="button" variant="outline" className="h-11 px-4" onClick={() => {
            form.reset(defaultValues());
            params.reset();
          }}>Đặt lại</Button>
        </div>
      </form>
    </FormProvider>
  );
}
