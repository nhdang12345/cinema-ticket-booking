import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCheckout } from '@/features/tickets/api.js';
import MyBookingDetailPage from '@/pages/tickets/MyBookingDetailPage.jsx';
import MyBookingsPage from '@/pages/tickets/MyBookingsPage.jsx';

const authState = vi.hoisted(() => ({ user: null, isInitializing: false }));
vi.mock('@/features/auth/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('@/features/tickets/api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openCheckout: vi.fn(),
}));

const showtime = {
  id: 's1', movieTitle: 'Phim A', cinemaName: 'Rạp A', roomName: 'Phòng 1', format: '2D',
  startsAt: '2026-12-27T12:30:00.000Z', endsAt: '2026-12-27T14:30:00.000Z',
};
const summary = {
  id: 'b1', bookingCode: 'ABCDE12345', status: 'pending_payment', refundStatus: 'none',
  createdAt: '2026-12-26T03:00:00.000Z', showtime, totalAmount: 80000,
};
const detail = {
  ...summary, paymentExpiresAt: '2026-12-26T03:10:00.000Z', seatTotal: 80000, comboTotal: 0, canCancel: true,
  seats: [{ seatId: 'a1', label: 'A1', seatType: 'standard', unitPrice: 80000 }], combos: [], tickets: [],
  contact: { fullName: 'Nguyễn Văn A', email: 'a@example.com', phone: null },
};
const list = { data: [{ ...summary, seatLabels: ['A1', 'A2'] }], pagination: { page: 1, pageSize: 20, total: 45, totalPages: 3 } };
const json = (status, body) => new Response(JSON.stringify(body), { status });

let respond;
beforeEach(() => {
  authState.user = { id: 'u1', role: 'customer' };
  authState.isInitializing = false;
  respond = () => json(200, list);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => respond(new URL(url), options));
});
afterEach(() => vi.restoreAllMocks());

function renderPage(url = '/me/bookings') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/me/bookings" element={<MyBookingsPage />} />
          <Route path="/me/bookings/:bookingId" element={<MyBookingDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const lastQuery = () => Object.fromEntries(new URL(fetch.mock.calls.at(-1)[0]).searchParams);

describe('MyBookingsPage', () => {
  it('chờ khôi phục phiên, chưa mời đăng nhập và chưa gọi API', () => {
    authState.user = null;
    authState.isInitializing = true;
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
    expect(screen.queryByRole('link', { name: 'Đăng nhập' })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('chưa đăng nhập thì hiện liên kết đăng nhập', () => {
    authState.user = null;
    renderPage();
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('hiển thị danh sách và gửi đúng tham số lọc, sắp xếp, phân trang', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Phim A')).toBeInTheDocument();
    expect(screen.getByText('A1, A2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem chi tiết/ })).toHaveAttribute('href', '/me/bookings/b1');
    expect(lastQuery()).toEqual({ page: '1', pageSize: '20', sort: 'createdAt:desc' });

    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(lastQuery().page).toBe('2'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trạng thái' }), 'confirmed');
    await waitFor(() => expect(lastQuery()).toEqual({ page: '1', pageSize: '20', sort: 'createdAt:desc', status: 'confirmed' }));
    await user.click(screen.getByRole('button', { name: /Đặt lúc/ }));
    await waitFor(() => expect(lastQuery().sort).toBe('createdAt:asc'));
  });

  it('lỗi tải danh sách thì cho thử lại', async () => {
    const user = userEvent.setup();
    respond = () => json(500, { error: { code: 'INTERNAL', message: 'Lỗi máy chủ' } });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi máy chủ');
    respond = () => json(200, list);
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Phim A')).toBeInTheDocument();
  });
});

describe('MyBookingDetailPage', () => {
  it('thanh toán tiếp: tạo phiên rồi chuyển tới checkoutUrl', async () => {
    const user = userEvent.setup();
    const checkoutUrl = 'http://localhost:4200/checkout/p1';
    respond = (url) => json(200, { data: url.pathname.endsWith('/payment-sessions') ? { checkoutUrl } : detail });
    renderPage('/me/bookings/b1');
    await user.click(await screen.findByRole('button', { name: 'Thanh toán tiếp' }));
    await waitFor(() => expect(openCheckout).toHaveBeenCalledWith(checkoutUrl));
    const [url, options] = fetch.mock.calls.at(-1);
    expect(url).toMatch(/\/bookings\/b1\/payment-sessions$/);
    expect(options.method).toBe('POST');
  });

  it('hủy sau khi xác nhận rồi tải lại đơn', async () => {
    const user = userEvent.setup();
    let current = detail;
    respond = (url) => {
      if (!url.pathname.endsWith('/cancel')) return json(200, { data: current });
      current = { ...detail, status: 'cancelled', canCancel: false };
      return json(200, { data: { bookingCode: detail.bookingCode, status: 'cancelled', refundStatus: 'none' } });
    };
    renderPage('/me/bookings/b1');
    await user.click(await screen.findByRole('button', { name: 'Hủy đặt vé' }));
    await user.click(await screen.findByRole('button', { name: 'Xác nhận hủy' }));
    expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thanh toán tiếp' })).not.toBeInTheDocument();
  });
});
