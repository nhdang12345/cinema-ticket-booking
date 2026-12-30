import { formatDay } from './format.js';
import { RANGE_OPTIONS, useCinemaOptions } from './hooks.js';

export function ReportFilters({ filters }) {
  const cinemas = useCinemaOptions({ enabled: filters.canPickCinema });

  return (
    <div className="flex flex-wrap items-end gap-4">
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Khoảng thời gian</legend>
        <div className="inline-flex rounded-md border p-0.5">
          {RANGE_OPTIONS.map((option) => {
            const active = filters.range === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => filters.setRange(option.value)}
                className={`rounded px-3 py-1.5 text-sm ${
                  active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {filters.canPickCinema && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Rạp
          <select
            value={filters.cinemaId}
            onChange={(event) => filters.setCinemaId(event.target.value)}
            disabled={cinemas.isLoading}
            className="h-9 min-w-48 rounded-md border bg-background px-3 text-sm font-normal"
          >
            <option value="">Tất cả rạp</option>
            {cinemas.data?.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <p className="pb-2 text-sm text-muted-foreground">
        Từ {formatDay(filters.from)} đến {formatDay(filters.to)}
      </p>
    </div>
  );
}