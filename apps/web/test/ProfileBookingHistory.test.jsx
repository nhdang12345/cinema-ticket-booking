import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { ticketsApi } from '@/features/tickets/api.js';
import ProfilePage from '@/pages/auth/ProfilePage.jsx';

vi.mock('@/features/auth/AuthContext.jsx', () => ({
  useAuth: vi.fn(),
}));

vi.mock('@/features/tickets/api.js', () => ({
  ticketsApi: { myBookings: vi.fn() },
}));

const account = {
  id: 'user-a15',
  role: 'customer',
  fullName: 'Nguyễn Văn A',
  email: 'a15@example.com',
};

const booking = {
  id: 'booking-a15',
  bookingCode: 'ABCDE12345',
  status: 'confirmed',
  showtime: {
    movieTitle: 'Phim A15',
    cinemaName: 'Rạp A15',
    startsAt: '2026-12-27T12:30:00.000Z',
  },
};

function renderProfile(role = 'customer') {
  const user = { ...account, role };
  vi.mocked(useAuth).mockReturnValue({
    user,
    isInitializing: false,
    getProfile: vi.fn().mockResolvedValue(user),
  });

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/me/bookings" element={<h1>Vé của tôi</h1>} />
          <Route path="/me/bookings/:bookingId" element={<h1>Chi tiết đơn đặt vé</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.resetAllMocks());

describe('A15: lịch sử đặt vé trong hồ sơ', () => {
  it('yêu cầu ba đơn gần nhất và dẫn đến trang chi tiết', async () => {
    const user = userEvent.setup();
    vi.mocked(ticketsApi.myBookings).mockResolvedValue({ data: [booking] });

    renderProfile();

    const detail = await screen.findByRole('link', {
      name: 'Xem chi tiết đơn ABCDE12345',
    });

    expect(detail).toHaveTextContent('Phim A15');
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(ticketsApi.myBookings).toHaveBeenCalledWith({
      page: 1,
      pageSize: 3,
      sort: 'createdAt:desc',
    });
    expect(screen.getByRole('link', { name: 'Xem tất cả vé' }))
      .toHaveAttribute('href', '/me/bookings');

    await user.click(detail);
    expect(screen.getByRole('heading', { name: 'Chi tiết đơn đặt vé' }))
      .toBeInTheDocument();
  });

  it('hiển thị đúng thông báo khi khách chưa đặt vé', async () => {
    vi.mocked(ticketsApi.myBookings).mockResolvedValue({ data: [] });

    renderProfile();

    expect(await screen.findByText('Bạn chưa đặt vé nào')).toBeInTheDocument();
  });

  it('cho thử lại khi tải lịch sử thất bại', async () => {
    const user = userEvent.setup();
    vi.mocked(ticketsApi.myBookings)
      .mockRejectedValueOnce(new Error('Không thể tải danh sách vé'))
      .mockResolvedValueOnce({ data: [booking] });

    renderProfile();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByRole('link', { name: 'Xem chi tiết đơn ABCDE12345' }))
      .toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('không gọi API lịch sử khi admin xem hồ sơ', async () => {
    renderProfile('admin');

    expect(await screen.findByText(account.fullName)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lịch sử đặt vé' }))
      .not.toBeInTheDocument();
    expect(ticketsApi.myBookings).not.toHaveBeenCalled();
  });
});
