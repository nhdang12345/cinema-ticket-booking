import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '@/pages/admin/DashboardPage.jsx';
import { rangeToDates } from '@/features/reports/hooks.js';

const authState = vi.hoisted(() => ({ user: null }));
vi.mock('@/features/auth/AuthContext.jsx', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuth: () => authState,
}));

const sales = { revenue: 1_250_000, ticketsSold: 12, occupancyRate: 0.125 };
let responses;
let requests;

beforeAll(() => {
  // Recharts cần ResizeObserver, jsdom không có sẵn
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  authState.user = { id: 'u-admin', role: 'admin', cinemaId: null };
  requests = [];
  responses = {
    '/cinemas': [{ id: 'c1', name: 'Rạp A' }],
    '/admin/reports/summary': { ...sales, bookings: 5, comboRevenue: 90_000 },
    '/admin/reports/revenue-by-day': [{ date: '2026-12-10', revenue: 1_250_000, ticketsSold: 12 }],
    '/admin/reports/top-movies': [{ movieId: 'm1', title: 'Phim Một', ...sales }],
    '/admin/reports/by-cinema': [{ cinemaId: 'c1', name: 'Rạp A', ...sales }],
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(input);
    url.pathname = url.pathname.replace(/^\/api/, ''); // tiền tố phụ thuộc VITE_API_URL
    requests.push(url);
    const data = responses[url.pathname];
    return new Response(
      JSON.stringify(data ? { data } : { error: { code: 'INTERNAL_ERROR', message: 'Lỗi' } }),
      { status: data ? 200 : 500, headers: { 'Content-Type': 'application/json' } },
    );
  });
});
afterEach(() => vi.restoreAllMocks());

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
function renderPage(url = '/admin', client = newClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const requestsTo = (name) => requests.filter((url) => url.pathname === `/admin/reports/${name}`);

describe('rangeToDates', () => {
  it('tính theo ngày Việt Nam và gồm cả hôm nay', () => {
    // 18:00 UTC ngày 10/12 = 01:00 ngày 11/12 giờ Việt Nam
    expect(rangeToDates('7d', new Date('2026-12-10T18:00:00Z'))).toEqual({ from: '2026-12-05', to: '2026-12-11' });
  });
});

describe('DashboardPage', () => {
  it('hiển thị số liệu từ API', async () => {
    renderPage();
    const tickets = (await screen.findByText('Vé đã bán')).parentElement;
    await waitFor(() => expect(tickets).toHaveTextContent('12'));
    expect(screen.getByText('Tỉ lệ lấp đầy').parentElement).toHaveTextContent('12,5%');
    expect(screen.getByText('Doanh thu combo').parentElement).toHaveTextContent('90.000');
    expect(await screen.findByRole('rowheader', { name: /Phim Một/ })).toBeInTheDocument();
    const cinemas = await screen.findByRole('region', { name: 'Doanh thu theo rạp' });
    expect(within(cinemas).getByRole('row', { name: /Rạp A/ })).toHaveTextContent('1.250.000');
    expect(await screen.findByRole('option', { name: 'Rạp A' })).toBeInTheDocument();
    expect(requestsTo('summary')[0].search).toMatch(/^\?from=\d{4}-\d\d-\d\d&to=\d{4}-\d\d-\d\d$/);
  });

  it('đổi khoảng thời gian thì gọi lại API với ngày mới', async () => {
    const user = userEvent.setup();
    renderPage('/admin?range=7d');
    expect(screen.getByRole('button', { name: '7 ngày' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '90 ngày' }));
    expect(screen.getByRole('button', { name: '90 ngày' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(requestsTo('summary')).toHaveLength(2));
    const { from, to } = Object.fromEntries(requestsTo('summary')[1].searchParams);
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(89);
  });

  it('chọn một rạp thì lọc theo rạp đó và ẩn bảng so sánh rạp', async () => {
    renderPage('/admin?cinemaId=c1');
    expect(await screen.findByRole('rowheader', { name: /Phim Một/ })).toBeInTheDocument();
    expect(requestsTo('top-movies')[0].searchParams.get('cinemaId')).toBe('c1');
    expect(screen.queryByRole('heading', { name: 'Doanh thu theo rạp' })).not.toBeInTheDocument();
    expect(requestsTo('by-cinema')).toHaveLength(0);
  });

  it('manager không thấy ô chọn rạp và không gửi cinemaId trên URL', async () => {
    authState.user = { id: 'u-manager', role: 'manager', cinemaId: 'c1' };
    renderPage('/admin?cinemaId=c2');
    expect(await screen.findByRole('rowheader', { name: /Phim Một/ })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Rạp' })).not.toBeInTheDocument();
    expect(requests.some((url) => url.pathname === '/cinemas' || url.searchParams.has('cinemaId'))).toBe(false);
    expect(requestsTo('by-cinema')).toHaveLength(0);
  });

  it('đổi tài khoản thì tải lại, không dùng số liệu của tài khoản trước', async () => {
    const client = newClient();
    const { unmount } = renderPage('/admin', client);
    expect(await screen.findByRole('rowheader', { name: /Phim Một/ })).toBeInTheDocument();
    unmount();

    authState.user = { id: 'u-manager', role: 'manager', cinemaId: 'c1' };
    responses['/admin/reports/top-movies'] = [{ movieId: 'm2', title: 'Phim Hai', ...sales }];
    renderPage('/admin', client);
    expect(screen.queryByText('Phim Một')).not.toBeInTheDocument();
    expect(await screen.findByRole('rowheader', { name: /Phim Hai/ })).toBeInTheDocument();
  });

  it('không có phim nào bán được thì ghi rõ là chưa có dữ liệu', async () => {
    responses['/admin/reports/top-movies'] = [];
    renderPage();
    expect(await screen.findByText('Chưa có dữ liệu trong khoảng thời gian này.')).toBeInTheDocument();
  });

  it('một báo cáo lỗi thì phần còn lại vẫn hiện và thử lại được', async () => {
    const user = userEvent.setup();
    const summary = responses['/admin/reports/summary'];
    responses['/admin/reports/summary'] = null;
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được một phần báo cáo');
    expect(await screen.findByRole('rowheader', { name: /Phim Một/ })).toBeInTheDocument();

    responses['/admin/reports/summary'] = summary;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByText('Vé đã bán').parentElement).toHaveTextContent('12');
  });
});
