import { USE_MOCK_REPORTS } from '@/features/reports/api.js';
import { useReport, useReportFilters } from '@/features/reports/hooks.js';
import { KpiCards } from '@/features/reports/KpiCards.jsx';
import { ReportFilters } from '@/features/reports/ReportFilters.jsx';
import { RevenueChart } from '@/features/reports/RevenueChart.jsx';
import { TopMoviesTable } from '@/features/reports/TopMoviesTable.jsx';

export default function DashboardPage() {
  const filters = useReportFilters();
  const summary = useReport('summary', filters);
  const revenueByDay = useReport('revenueByDay', filters);
  const topMovies = useReport('topMovies', filters);
  const failed = [summary, revenueByDay, topMovies].some((query) => query.isError);

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Tổng quan</h1>
        {USE_MOCK_REPORTS && (
          <p role="note" className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
            Đang hiển thị <strong>dữ liệu mẫu</strong>. Số liệu thật sẽ có khi API báo cáo hoàn thành.
          </p>
        )}
      </header>

      <ReportFilters filters={filters} />

      {failed && (
        <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Không tải được một phần báo cáo. Vui lòng thử lại.
        </p>
      )}

      <KpiCards query={summary} />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <RevenueChart query={revenueByDay} />
        </div>
        <div className="lg:col-span-2">
          <TopMoviesTable query={topMovies} />
        </div>
      </div>
    </section>
  );
}