import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBookingSession } from '@/features/booking/session.js';
import PaymentResultPage from '@/pages/booking/PaymentResultPage.jsx';

const auth = vi.hoisted(() => ({ current: { user: null, isInitializing: false } }));
vi.mock('@/features/auth/AuthContext.jsx', () => ({ useAuth: () => auth.current }));

const BOOKING = '33333333-3333-4333-8333-333333333333';
const SHOWTIME = '11111111-1111-4111-8111-111111111111';
const LOOKUP = 'POST /bookings/lookup';
const MINE = `GET /me/bookings/${BOOKING}`;
const customer = { id: 'u1', role: 'customer' };

let calls;
let respond;

const booking = (status, extra = {}) => ({
  bookingCode: 'ABCDE12345', status, refundStatus: 'none', totalAmount: 160000, maskedEmail: 'b***@example.com',
  showtime: {
    id: SHOWTIME, movieTitle: 'Phim thử', cinemaName: 'Rạp Một', roomName: 'P1', startsAt: '2030-01-01T12:00:00.000Z',
  },
  seats: [{ label: 'A1' }, { label: 'A2' }], ...extra,
});
const ok = (data) => ({ ok: true, status: 200, json: async () => ({ data }) });
const fail = (status, code) => ({ ok: false, status, json: async () => ({ error: { code, message: 'Lỗi' } }) });

function page(client = new QueryClient()) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/booking/payment-result?bookingId=${BOOKING}`]}>
        <PaymentResultPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const saveGuestBooking = () => saveBookingSession(SHOWTIME, {
  phase: 'booked', userId: null, hold: { holdId: 'h', holdToken: 'secret' },
  booking: { id: BOOKING, bookingCode: 'ABCDE12345' }, contact: { fullName: 'Lê Bình', email: 'b@example.com' },
});

beforeEach(() => {
  auth.current = { user: null, isInitializing: false };
  calls = [];
  respond = () => ok(booking('confirmed'));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, { method, body }) => {
    const { pathname, search } = new URL(url);
    const call = { route: `${method} ${pathname.replace(/^\/api/, '')}${search}`, body: body && JSON.parse(body) };
    calls.push(call);
    return respond(call);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('PaymentResultPage', () => {
  it('khách vãng lai: tra cứu bằng mã và email đã lưu, bỏ token khi có kết quả', async () => {
    saveGuestBooking();
    render(page());
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công' })).toBeInTheDocument();
    expect(calls).toEqual([{ route: LOOKUP, body: { bookingCode: 'ABCDE12345', email: 'b@example.com' } }]);
    expect(screen.getByText('ABCDE12345')).toBeInTheDocument();
    expect(screen.getByText('A1, A2')).toBeInTheDocument();
    expect(screen.getByText(/Vé đã gửi qua email b\*\*\*@example.com/)).toBeInTheDocument();
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('secret');
  });

  it('chờ khôi phục đăng nhập rồi mới đọc đơn của khách hàng', async () => {
    auth.current = { user: null, isInitializing: true };
    respond = () => ok(booking('confirmed', { maskedEmail: undefined, contact: { email: 'an@example.com' } }));
    const client = new QueryClient();
    const { rerender } = render(page(client));
    expect(screen.getByRole('status')).toHaveTextContent('Đang kiểm tra');
    expect(calls).toHaveLength(0);
    auth.current = { user: customer, isInitializing: false };
    rerender(page(client));
    expect(await screen.findByText(/an@example.com/)).toBeInTheDocument();
    expect(calls.map((call) => call.route)).toEqual([MINE]);
  });

  it('đăng nhập sau khi đặt vãng lai thì vẫn xem được bằng thông tin đã lưu', async () => {
    saveGuestBooking();
    auth.current = { user: customer, isInitializing: false };
    respond = ({ route }) => (route === MINE ? fail(404, 'NOT_FOUND') : ok(booking('confirmed')));
    render(page());
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công' })).toBeInTheDocument();
    expect(calls.map((call) => call.route)).toEqual([MINE, LOOKUP]);
  });

  it('không có thông tin đơn thì dẫn tới trang tra cứu, không gọi API', () => {
    render(page());
    expect(screen.getByRole('link', { name: 'Tra cứu vé' })).toHaveAttribute('href', '/tickets/lookup');
    expect(calls).toHaveLength(0);
  });

  it('giãn dần khi chờ, tối đa 8 request mỗi lượt, rồi cho kiểm tra lại', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    saveGuestBooking();
    respond = () => ok(booking('pending_payment'));
    render(page());
    expect(await screen.findByRole('heading', { name: 'Đang chờ xác nhận thanh toán' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kiểm tra lại' })).not.toBeInTheDocument();
    // Tiến từng bước nhỏ để mỗi hẹn giờ kế tiếp kịp được đặt sau khi có phản hồi.
    const advance = async (seconds) => {
      for (let i = 0; i < seconds * 2; i += 1) await act(() => vi.advanceTimersByTimeAsync(500));
    };
    await advance(10);
    expect(calls.length).toBeLessThanOrEqual(4);
    await advance(290);
    expect(calls).toHaveLength(8);

    respond = () => ok(booking('confirmed'));
    await user.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công' })).toBeInTheDocument();
    expect(calls).toHaveLength(9);
  });

  it('gặp 429 thì dừng hẳn, báo rõ và cho thử lại', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    saveGuestBooking();
    respond = () => (calls.length === 1 ? ok(booking('pending_payment')) : fail(429, 'RATE_LIMITED'));
    render(page());
    await screen.findByRole('heading', { name: 'Đang chờ xác nhận thanh toán' });
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(await screen.findByRole('alert')).toHaveTextContent('kiểm tra quá nhiều lần');
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(calls).toHaveLength(2);

    respond = () => ok(booking('confirmed'));
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Đặt vé thành công' })).toBeInTheDocument();
  });

  it.each([
    ['payment_failed', 'none', 'Thanh toán không thành công', /Ghế đã được nhả/],
    ['expired', 'none', 'Đơn đã hết hạn thanh toán', /Ghế đã được nhả/],
    ['expired', 'pending', 'Đơn đã hết hạn thanh toán', /đang được hoàn lại/],
    ['cancelled', 'refunded', 'Đơn đã được hủy', /đã được hoàn lại/],
    ['cancelled', 'failed', 'Đơn đã được hủy', /liên hệ rạp/],
  ])('hiển thị trạng thái %s, hoàn tiền %s', async (status, refundStatus, title, text) => {
    saveGuestBooking();
    respond = () => ok(booking(status, { refundStatus }));
    render(page());
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chọn lại ghế' })).toHaveAttribute('href', `/booking/${SHOWTIME}`);
  });
});
