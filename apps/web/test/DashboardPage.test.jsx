import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import DashboardPage from '@/pages/admin/DashboardPage.jsx';
import { rangeToDates } from '@/features/reports/hooks.js';
import { mockRevenueByDay, mockSummary } from '@/features/reports/mock.js';

const authState = vi.hoisted(() => ({ user: { role: 'admin' } }));
vi.mock('@/features/auth/AuthContext.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => authState,
}));

beforeAll(() => {
  // Recharts cần ResizeObserver, jsdom không có sẵn
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  authState.user = { role: 'admin' };
});

function renderPage(url = '/admin') {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    new Response(
      JSON.stringify({
        data: [{ id: 'c1', name: 'Rạp A' }],
        pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('rangeToDates', () => {
  it('tính theo ngày Việt Nam và gồm cả hôm nay', () => {
    // 18:00 UTC ngày 10/12 = 01:00 ngày 11/12 giờ Việt Nam
    expect(rangeToDates('7d', new Date('2026-12-10T18:00:00Z'))).toEqual({ from: '2026-12-05', to: '2026-12-11' });
  });
});

describe('dữ liệu mẫu báo cáo', () => {
  it('ổn định giữa các lần gọi và tổng khớp dữ liệu theo ngày', () => {
    const params = { from: '2026-12-01', to: '2026-12-07' };
    const rows = mockRevenueByDay(params);
    expect(rows).toHaveLength(7);
    expect(mockRevenueByDay(params)).toEqual(rows);
    expect(mockSummary(params).revenue).toBe(rows.reduce((sum, row) => sum + row.revenue, 0));
  });
});

describe('DashboardPage', () => {
  it('hiển thị nhãn dữ liệu mẫu, KPI, biểu đồ, top phim và danh sách rạp', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('dữ liệu mẫu');
    expect(screen.getByText('Vé đã bán')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Doanh thu theo ngày/ })).toBeInTheDocument();
    expect(await screen.findByText('Phim mẫu 01')).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Rạp A' })).toBeInTheDocument();
  });

  it('đọc khoảng thời gian từ URL và đổi được khi bấm', async () => {
    const user = userEvent.setup();
    renderPage('/admin?range=7d');
    expect(screen.getByRole('button', { name: '7 ngày' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '90 ngày' }));
    expect(screen.getByRole('button', { name: '90 ngày' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('manager không thấy ô chọn rạp và không gọi danh sách rạp', async () => {
    authState.user = { role: 'manager', cinemaId: 'c1' };
    renderPage('/admin?cinemaId=c2');
    expect(await screen.findByText('Phim mẫu 01')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Rạp' })).not.toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});