import { useReport, useReportFilters } from '@/features/reports/hooks.js';
import { KpiCards } from '@/features/reports/KpiCards.jsx';
import { RankingTable } from '@/features/reports/RankingTable.jsx';
import { ReportFilters } from '@/features/reports/ReportFilters.jsx';
import { RevenueChart } from '@/features/reports/RevenueChart.jsx';

export default function DashboardPage() {
  const filters = useReportFilters();
  const comparesCinemas = filters.canPickCinema && !filters.cinemaId;
  const summary = useReport('summary', filters);
  const revenueByDay = useReport('revenueByDay', filters);
  const topMovies = useReport('topMovies', filters);
  const byCinema = useReport('byCinema', filters, { enabled: comparesCinemas });
  const failed = [summary, revenueByDay, topMovies, byCinema].filter((query) => query.isError);

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-bold">Tổng quan</h1>

      <ReportFilters filters={filters} />

      {failed.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <p>Không tải được một phần báo cáo.</p>
          <button type="button" className="font-medium underline" onClick={() => failed.forEach((query) => query.refetch())}>
            Thử lại
          </button>
        </div>
      )}

      <div className="space-y-2">
        <KpiCards query={summary} />
        <p className="text-sm text-muted-foreground">
          Doanh thu và số vé tính theo ngày đơn được xác nhận, không gồm đơn đã hủy. Tỉ lệ lấp đầy chỉ tính các suất
          chiếu trong khoảng này, vé bán trước cho suất chiếu sau đó chưa được tính.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <RevenueChart query={revenueByDay} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <RankingTable
            id="top-movies-title"
            title="Top phim theo doanh thu"
            nameLabel="Phim"
            getKey={(row) => row.movieId}
            getName={(row) => row.title}
            query={topMovies}
          />
        </div>
      </div>

      {comparesCinemas && (
        <RankingTable
          id="by-cinema-title"
          title="Doanh thu theo rạp"
          nameLabel="Rạp"
          getKey={(row) => row.cinemaId}
          getName={(row) => row.name}
          query={byCinema}
        />
      )}
    </section>
  );
}
