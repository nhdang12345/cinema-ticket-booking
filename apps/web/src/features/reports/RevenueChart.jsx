import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCompact, formatDay, formatNumber, formatVnd } from './format.js';

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 };

export function RevenueChart({ query }) {
  return (
    <section aria-labelledby="revenue-title" className="rounded-lg border bg-card p-4">
      <h2 id="revenue-title" className="font-semibold">
        Doanh thu theo ngày (VND)
      </h2>

      <div className="mt-4 h-72">
        {query.data ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={query.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="date" tickFormatter={formatDay} tickLine={false} axisLine={false} minTickGap={24} tick={axisTick} />
              <YAxis tickFormatter={formatCompact} tickLine={false} axisLine={false} width={56} tick={axisTick} />
              <Tooltip
                formatter={(value) => [formatVnd(value), 'Doanh thu']}
                labelFormatter={formatDay}
                cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
                contentStyle={{
                  background: 'var(--popover)',
                  color: 'var(--popover-foreground)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                }}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke="var(--primary)"
                strokeWidth={2}
                fill="var(--primary)"
                fillOpacity={0.12}
                activeDot={{ r: 4 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : query.isError ? (
          <p className="text-sm text-muted-foreground">Không tải được.</p>
        ) : (
          <div className="h-full animate-pulse rounded bg-muted" aria-hidden="true" />
        )}
      </div>

      {query.data && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Xem dạng bảng</summary>
          <table className="mt-2 w-full text-left">
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-1 font-medium">Ngày</th>
                <th scope="col" className="py-1 text-right font-medium">Vé</th>
                <th scope="col" className="py-1 text-right font-medium">Doanh thu</th>
              </tr>
            </thead>
            <tbody>
              {query.data.map((row) => (
                <tr key={row.date} className="border-b last:border-0">
                  <td className="py-1">{formatDay(row.date)}</td>
                  <td className="py-1 text-right tabular-nums">{formatNumber(row.ticketsSold)}</td>
                  <td className="py-1 text-right tabular-nums">{formatVnd(row.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
