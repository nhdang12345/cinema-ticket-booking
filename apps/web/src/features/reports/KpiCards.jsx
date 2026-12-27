import { formatNumber, formatPercent, formatVnd } from './format.js';

const ITEMS = [
  { label: 'Doanh thu', value: (data) => formatVnd(data.revenue) },
  { label: 'Vé đã bán', value: (data) => formatNumber(data.ticketsSold) },
  { label: 'Tỉ lệ lấp đầy', value: (data) => formatPercent(data.occupancyRate) },
  { label: 'Doanh thu combo', value: (data) => formatVnd(data.comboRevenue) },
];

export function KpiCards({ query }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy={query.isLoading}>
      {ITEMS.map((item) => (
        <div key={item.label} className="rounded-lg border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">
            {query.data ? (
              item.value(query.data)
            ) : query.isError ? (
              '—'
            ) : (
              <span className="inline-block h-7 w-28 animate-pulse rounded bg-muted" aria-hidden="true" />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
