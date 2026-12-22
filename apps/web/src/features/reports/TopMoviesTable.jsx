import { formatNumber, formatPercent, formatVnd } from './format.js';

export function TopMoviesTable({ query }) {
  return (
    <section aria-labelledby="top-movies-title" className="rounded-lg border bg-card p-4">
      <h2 id="top-movies-title" className="font-semibold">
        Top phim theo doanh thu
      </h2>
      {query.data ? (
        <table className="mt-3 w-full text-left text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-2 font-medium">Phim</th>
              <th scope="col" className="py-2 text-right font-medium">Doanh thu</th>
              <th scope="col" className="py-2 text-right font-medium">Vé</th>
              <th scope="col" className="py-2 text-right font-medium">Lấp đầy</th>
            </tr>
          </thead>
          <tbody>
            {query.data.map((movie, index) => (
              <tr key={movie.movieId} className="border-b last:border-0">
                <td className="py-2">
                  <span className="mr-2 text-muted-foreground tabular-nums">{index + 1}.</span>
                  {movie.title}
                </td>
                <td className="py-2 text-right tabular-nums">{formatVnd(movie.revenue)}</td>
                <td className="py-2 text-right tabular-nums">{formatNumber(movie.ticketsSold)}</td>
                <td className="py-2 text-right tabular-nums">{formatPercent(movie.occupancyRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="mt-3 h-48 animate-pulse rounded bg-muted" aria-hidden="true" />
      )}
    </section>
  );
}