import { formatNumber, formatPercent, formatVnd } from './format.js';

/** Bảng xếp hạng theo doanh thu, dùng cho phim và cho rạp. */
export function RankingTable({ id, title, nameLabel, getName, getKey, query }) {
  let content;
  if (query.data?.length) {
    content = (
      <div className="mt-3 overflow-x-auto" role="group" aria-labelledby={id} tabIndex={0}>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-2 font-medium">{nameLabel}</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Doanh thu</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Vé</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Lấp đầy</th>
            </tr>
          </thead>
          <tbody>
            {query.data.map((row, index) => (
              <tr key={getKey(row)} className="border-b last:border-0">
                <th scope="row" className="py-2 font-normal">
                  <span className="mr-2 text-muted-foreground tabular-nums">{index + 1}.</span>
                  {getName(row)}
                </th>
                <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">{formatVnd(row.revenue)}</td>
                <td className="py-2 pl-3 text-right tabular-nums">{formatNumber(row.ticketsSold)}</td>
                <td className="py-2 pl-3 text-right tabular-nums">{formatPercent(row.occupancyRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else if (query.data) {
    content = <p className="mt-3 text-sm text-muted-foreground">Chưa có dữ liệu trong khoảng thời gian này.</p>;
  } else if (query.isError) {
    content = <p className="mt-3 text-sm text-muted-foreground">Không tải được.</p>;
  } else {
    content = <div className="mt-3 h-48 animate-pulse rounded bg-muted" aria-hidden="true" />;
  }

  return (
    <section aria-labelledby={id} className="rounded-lg border bg-card p-4">
      <h2 id={id} className="font-semibold">{title}</h2>
      {content}
    </section>
  );
}
