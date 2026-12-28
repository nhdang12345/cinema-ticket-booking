import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, Clock3, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format.js';
import { cn } from '@/lib/utils';
import { CatalogResults, MoviePoster } from './CatalogResults.jsx';
import { groupShowtimes } from './params.js';
import { movieShowtimeOptions } from './queries.js';

const steps = [
  { key: 'date', label: 'Ngày chiếu' },
  { key: 'city', label: 'Thành phố' },
  { key: 'cinemaId', label: 'Rạp chiếu' },
  { key: 'showtimeId', label: 'Suất chiếu' },
];
const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' });

function dayInstant(day) {
  return `${day}T12:00:00+07:00`;
}

function Choice({ selected, onClick, children }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      className={cn(
        'min-h-12 min-w-0 rounded-xl border px-3.5 py-2.5 text-left text-sm outline-none',
        'transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/50 hover:bg-accent',
      )}>
      {children}
    </button>
  );
}

function SelectionSummary({ movie, date, city, cinema, showtime, nextRef, onContinue }) {
  return (
    <aside aria-label="Tóm tắt lựa chọn" className="cinema-stage sticky bottom-2 z-20 rounded-2xl p-3.5 shadow-lg sm:bottom-4 sm:p-4">
      <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto] lg:gap-6">
        <div className="flex min-w-0 items-start gap-3 sm:items-center">
          <div className="hidden w-11 shrink-0 sm:block"><MoviePoster movie={movie} /></div>
          <div className="min-w-0 space-y-1.5">
            <p className="break-words text-base font-semibold leading-tight">{movie.title}</p>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--cinema-stage-muted)]" aria-live="polite">
              <div className="flex min-w-0 items-start gap-1.5">
                <dt><CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="sr-only">Ngày chiếu</span></dt>
                <dd className="tabular-nums">{date ? formatDate(dayInstant(date)) : 'Chưa chọn ngày'}</dd>
              </div>
              <div className="flex min-w-0 items-start gap-1.5">
                <dt><MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="sr-only">Địa điểm</span></dt>
                <dd className="break-words">{[city, cinema?.name].filter(Boolean).join(' · ') || 'Chưa chọn rạp'}</dd>
              </div>
              <div className="flex min-w-0 items-start gap-1.5">
                <dt><Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="sr-only">Suất chiếu</span></dt>
                <dd className="break-words tabular-nums">
                  {showtime ? `${formatTime(showtime.startsAt)} · ${showtime.format} · ${showtime.room.name}` : 'Chưa chọn suất'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
        <Button asChild={Boolean(showtime)} disabled={!showtime} size="lg"
          className="h-11 w-full bg-[var(--cinema-stage-foreground)] text-[var(--cinema-stage)] hover:bg-[var(--cinema-stage-muted)] sm:w-auto">
          {showtime ? (
            <Link ref={nextRef} to={`/booking/${showtime.id}`} onClick={onContinue}>
              Tiếp tục chọn ghế <ArrowRight aria-hidden="true" />
            </Link>
          ) : <>Tiếp tục chọn ghế <ArrowRight aria-hidden="true" /></>}
        </Button>
      </div>
    </aside>
  );
}

export default function ShowtimePicker({ movie }) {
  const schedule = useQuery(movieShowtimeOptions(movie.id));
  const [search, setSearch] = useSearchParams();
  const [open, setOpen] = useState(null);
  const [focusTarget, setFocusTarget] = useState(null);
  const [notice, setNotice] = useState('');
  const controls = useRef({});
  const nextRef = useRef(null);

  const groups = groupShowtimes(schedule.data ?? []);
  const dates = [...new Set(groups.map((group) => group.day))].sort();
  const date = dates.find((value) => value === search.get('date'));
  const dayGroups = groups.filter((group) => group.day === date);
  const cities = [...new Set(dayGroups.map((group) => group.cinema.city))].sort((a, b) => a.localeCompare(b, 'vi'));
  const city = cities.find((value) => value === search.get('city'));
  const cinemas = dayGroups.filter((group) => group.cinema.city === city);
  const venue = cinemas.find((group) => group.cinema.id === search.get('cinemaId'));
  const showtime = venue?.rows.find((row) => row.id === search.get('showtimeId'));
  const selected = [date, city, venue?.cinema.id, showtime?.id];
  const pending = selected.findIndex((value) => !value);
  const lastAvailable = pending === -1 ? steps.length - 1 : pending;
  const active = steps.slice(0, lastAvailable + 1).some((step) => step.key === open) ? open : steps[lastAvailable].key;

  useEffect(() => {
    if (focusTarget === 'next') {
      nextRef.current?.focus();
    }
    else if (focusTarget === active) {
      controls.current[active]?.focus();
    }
  }, [focusTarget, active, showtime?.id]);

  function choose(index, value) {
    if (selected[index] !== value) {
      const params = new URLSearchParams(search);
      steps.slice(index + 1).forEach(({ key }) => params.delete(key));
      params.set(steps[index].key, value);
      setSearch(params, { replace: true, preventScrollReset: true });
    }
    const next = steps[index + 1]?.key;
    setNotice('');
    setOpen(next ?? steps[index].key);
    setFocusTarget(next ?? 'next');
  }

  function continueToSeats(event) {
    if (Date.parse(showtime.startsAt) <= Date.now()) {
      event.preventDefault();
      const params = new URLSearchParams(search);
      params.delete('showtimeId');
      setSearch(params, { replace: true, preventScrollReset: true });
      setNotice('Suất này đã đến giờ chiếu. Hãy chọn suất khác.');
      setFocusTarget('showtimeId');
      void schedule.refetch();
    }
  }

  const values = [
    date && formatDate(dayInstant(date)), city, venue?.cinema.name,
    showtime && `${formatTime(showtime.startsAt)} · ${showtime.format} · ${showtime.room.name}`,
  ];
  const options = [
    dates.map((value) => ({ value, label: formatDate(dayInstant(value)), detail: weekday.format(new Date(dayInstant(value))) })),
    cities.map((value) => ({ value, label: value })),
    cinemas.map(({ cinema }) => ({ value: cinema.id, label: cinema.name, detail: cinema.address })),
    (venue?.rows ?? []).map((row) => ({
      value: row.id,
      label: `${formatTime(row.startsAt)} · ${row.format}`,
      detail: `${row.room.name} · Kết thúc ${formatTime(row.endsAt)}`,
    })),
  ];

  return (
    <section className="mx-auto max-w-5xl space-y-5 pb-5">
      <header className="space-y-3">
        <Link to={`/movies/${movie.id}`} className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <ArrowLeft aria-hidden="true" className="size-4" /> Chi tiết phim
        </Link>
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Chọn suất chiếu</h1>
          {schedule.data && schedule.isFetching && <p role="status" className="text-sm text-muted-foreground">Đang cập nhật lịch chiếu…</p>}
        </div>
        <p className="break-words text-muted-foreground">{movie.title}</p>
      </header>

      <CatalogResults query={{ ...schedule, data: schedule.data && { data: dates } }}
        emptyText="Phim chưa có suất chiếu mở bán." emptyHelp="Bạn có thể quay lại khi lịch chiếu được cập nhật.">
        <ol className="divide-y rounded-2xl border bg-card">
          {steps.map(({ key, label }, index) => (
            <li key={key} className="p-3 sm:p-4">
              <h2>
                <button type="button" ref={(element) => { controls.current[key] = element; }}
                  disabled={index > lastAvailable} aria-expanded={active === key} aria-controls={`showtime-choices-${key}`}
                  onClick={() => { setOpen(key); setFocusTarget(null); }}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring enabled:hover:bg-muted disabled:text-muted-foreground">
                  <span aria-hidden="true" className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold',
                    active === key ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}>{values[index] && active !== key ? <Check className="size-4" /> : index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    {values[index] && (
                      <>
                        {' '}
                        <span className="block break-words text-sm font-normal text-muted-foreground">{values[index]}</span>
                      </>
                    )}
                  </span>
                  <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 motion-safe:transition-transform', active === key && 'rotate-180')} />
                </button>
              </h2>
              <div id={`showtime-choices-${key}`} hidden={active !== key}>
                <div role="group" aria-label={label} className={cn(
                  'grid grid-cols-2 gap-2.5 px-2 pt-4 pb-2 md:grid-cols-4',
                  active === key && 'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-150',
                )}>
                  {options[index].map(({ value, label: name, detail }) => (
                    <Choice key={value} selected={selected[index] === value} onClick={() => choose(index, value)}>
                      <span className="block break-words font-semibold tabular-nums">{name}</span>
                      {detail && <span className="mt-1 block break-words text-xs"> {detail}</span>}
                    </Choice>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CatalogResults>

      {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
      <SelectionSummary movie={movie} date={date} city={city} cinema={venue?.cinema} showtime={showtime}
        nextRef={nextRef} onContinue={continueToSeats} />
    </section>
  );
}
