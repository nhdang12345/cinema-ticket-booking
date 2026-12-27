import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TicketLookupPage from '@/pages/tickets/TicketLookupPage.jsx';

const CODE = 'ABCDE12345';
const EMAIL = 'khach@example.com';
const booking = {
  bookingCode: CODE, status: 'confirmed', refundStatus: 'none', createdAt: '2026-12-20T03:00:00.000Z',
  paymentExpiresAt: '2026-12-20T03:10:00.000Z', totalAmount: 240000, seatTotal: 180000, comboTotal: 60000,
  canCancel: true, maskedEmail: 'k***@example.com',
  showtime: {
    id: 's1', movieTitle: 'Phim A', cinemaName: 'Rạp A', roomName: 'Phòng 1', format: '2D',
    startsAt: '2026-12-27T12:30:00.000Z', endsAt: '2026-12-27T14:30:00.000Z',
  },
  seats: [
    { seatId: 'a1', label: 'A1', seatType: 'standard', unitPrice: 80000 },
    { seatId: 'a2', label: 'A2', seatType: 'vip', unitPrice: 100000 },
  ],
  combos: [{ comboId: 'c1', name: 'Bắp nước', quantity: 2, unitPrice: 30000 }],
  tickets: [{ id: 't1', seatLabel: 'A1', status: 'issued' }, { id: 't2', seatLabel: 'A2', status: 'issued' }],
};

const json = (status, body) => new Response(JSON.stringify(body), { status });
const notFound = () => json(404, { error: { code: 'NOT_FOUND', message: 'Không tìm thấy' } });

function Location() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}

function renderPage(responses) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const path = Object.keys(responses).find((key) => new URL(url).pathname.endsWith(key));
    return responses[path]();
  });
  render(
    <MemoryRouter initialEntries={['/tickets/lookup']}>
      <TicketLookupPage />
      <Location />
    </MemoryRouter>,
  );
}

async function lookup(user, code = CODE.toLowerCase()) {
  await user.type(screen.getByLabelText(/Mã đặt chỗ/), code);
  await user.type(screen.getByLabelText(/Email/), EMAIL);
  await user.click(screen.getByRole('button', { name: 'Tra cứu' }));
}

async function confirmCancel(user) {
  await user.click(await screen.findByRole('button', { name: 'Hủy đặt vé' }));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Xác nhận hủy' }));
}

afterEach(() => vi.restoreAllMocks());

describe('TicketLookupPage', () => {
  it('báo lỗi nhập liệu và không gọi API', async () => {
    const user = userEvent.setup();
    renderPage({});
    await user.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(await screen.findByText(/Mã đặt chỗ không đúng/)).toBeInTheDocument();
    expect(screen.getByText('Email không hợp lệ')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('hiển thị kết quả, chỉ gửi mã và email trong body', async () => {
    const user = userEvent.setup();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    renderPage({ '/bookings/lookup': () => json(200, { data: booking }) });
    await lookup(user);

    expect(await screen.findByRole('heading', { name: 'Phim A' })).toHaveFocus();
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.getByText('k***@example.com')).toBeInTheDocument();
    expect(screen.getByText('Bắp nước × 2')).toBeInTheDocument();
    expect(screen.getByText(/240\.000/)).toBeInTheDocument();
    expect(screen.getAllByText('Chưa soát')).toHaveLength(2);

    const [url, options] = fetch.mock.calls[0];
    expect(url).not.toMatch(/ABCDE12345|example/i);
    expect(JSON.parse(options.body)).toEqual({ bookingCode: CODE, email: EMAIL });
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/tickets\/lookup$/);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('không tìm thấy đơn thì báo lỗi, không có nút hủy', async () => {
    const user = userEvent.setup();
    renderPage({ '/bookings/lookup': notFound });
    await lookup(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy đơn đặt vé');
    expect(screen.queryByRole('button', { name: 'Hủy đặt vé' })).not.toBeInTheDocument();
  });

  it('canCancel là false (đơn của tài khoản hoặc quá hạn hủy): ẩn nút hủy và hướng dẫn đăng nhập', async () => {
    const user = userEvent.setup();
    renderPage({ '/bookings/lookup': () => json(200, { data: { ...booking, canCancel: false } }) });
    await lookup(user);
    await screen.findByRole('heading', { name: 'Phim A' });
    expect(screen.queryByRole('button', { name: 'Hủy đặt vé' })).not.toBeInTheDocument();
    expect(screen.getByText(/vui lòng đăng nhập/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Vé của tôi' })).toHaveAttribute('href', '/me/bookings');
  });

  it('hủy sau khi xác nhận và cập nhật trạng thái đơn, vé, hoàn tiền', async () => {
    const user = userEvent.setup();
    renderPage({
      '/bookings/lookup': () => json(200, { data: booking }),
      '/bookings/cancel': () => json(200, { data: { bookingCode: CODE, status: 'cancelled', refundStatus: 'pending' } }),
    });
    await lookup(user);
    await user.click(await screen.findByRole('button', { name: 'Hủy đặt vé' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));

    expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
    expect(screen.getByText('Đang hoàn tiền')).toBeInTheDocument();
    expect(screen.getAllByText('Đã thu hồi')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Hủy đặt vé' })).not.toBeInTheDocument();
  });

  it('hủy báo 404: hướng dẫn đăng nhập và hủy trong lịch sử', async () => {
    const user = userEvent.setup();
    renderPage({ '/bookings/lookup': () => json(200, { data: booking }), '/bookings/cancel': notFound });
    await lookup(user);
    await confirmCancel(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Không hủy được đơn này tại đây');
    expect(screen.getByRole('link', { name: 'Vé của tôi' })).toHaveAttribute('href', '/me/bookings');
    expect(screen.getByText(/vui lòng đăng nhập/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy đặt vé' })).not.toBeInTheDocument();
  });
});
