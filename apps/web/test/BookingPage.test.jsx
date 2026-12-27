import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BookingPage from '@/pages/booking/BookingPage.jsx';
import { redirectTo } from '@/features/booking/redirect.js';

const auth = vi.hoisted(() => ({ current: { user: null, isInitializing: false } }));
vi.mock('@/features/auth/AuthContext.jsx', () => ({ useAuth: () => auth.current }));
vi.mock('@/features/booking/redirect.js', () => ({ redirectTo: vi.fn() }));

const SHOWTIME = '11111111-1111-4111-8111-111111111111';
const HOLD = '22222222-2222-4222-8222-222222222222';
const BOOKING = '33333333-3333-4333-8333-333333333333';
const TOKEN = 't'.repeat(43);
const UUID = /^[0-9a-f-]{36}$/;
const customer = { id: 'u1', role: 'customer', fullName: 'Trần An', email: 'an@example.com', phone: null };

const seats = [
  ['A1', 'standard'], ['A2', 'standard'], ['A3', 'standard'], ['A4', 'standard'], ['A5', 'vip'],
].map(([label, seatType], columnIndex) => ({ id: label, label, rowIndex: 0, columnIndex, seatType, capacity: 1, roomId: 'r' }));

// Máy chủ chậm hơn máy khách một giờ: nếu tin giờ máy khách thì lượt giữ hết hạn ngay.
const SKEW = -3_600_000;
const serverTime = (offset = 0) => new Date(Date.now() + SKEW + offset).toISOString();

let taken;
let routes;
let calls;

const ok = (data, status = 200) => ({ ok: true, status, json: async () => ({ data }) });
const fail = (status, code, message = 'Lỗi') => ({ ok: false, status, json: async () => ({ error: { code, message } }) });
const holdOf = (ids, ms = 600_000) =>
  ({ holdId: HOLD, holdToken: TOKEN, showtimeId: SHOWTIME, seatIds: ids, expiresAt: serverTime(ms) });
const callsTo = (route) => calls.filter((call) => call.route === route);

const HOLDS = `POST /showtimes/${SHOWTIME}/holds`;
const RELEASE = `DELETE /holds/${HOLD}`;
const CREATE = 'POST /bookings';
const PAY = `POST /bookings/${BOOKING}/payment-sessions`;
const AVAILABILITY = `GET /showtimes/${SHOWTIME}/seat-availability`;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/booking/${SHOWTIME}`]}>
        <Routes>
          <Route path="/booking/payment-result" element={<p>Trang kết quả</p>} />
          <Route path="/booking/:showtimeId" element={<BookingPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const seatButton = (label) => screen.findByRole('button', { name: new RegExp(`Ghế ${label},`) });
const click = async (user, name) => user.click(await screen.findByRole('button', { name }));

async function holdTwoSeats(user) {
  await user.click(await seatButton('A1'));
  await user.click(await seatButton('A2'));
  await click(user, 'Giữ ghế và tiếp tục');
  await screen.findByText('Ghế đã giữ: A1, A2');
}

async function goToReview(user) {
  await holdTwoSeats(user);
  await user.type(screen.getByLabelText(/Họ và tên/), 'Lê Bình');
  await user.type(screen.getByLabelText(/Email/), 'Binh@Example.com');
  await click(user, 'Xem lại đơn');
  await screen.findByRole('button', { name: 'Đặt vé' });
}

beforeEach(() => {
  auth.current = { user: null, isInitializing: false };
  taken = {};
  calls = [];
  routes = {
    [`GET /showtimes/${SHOWTIME}`]: () => ok({
      id: SHOWTIME, status: 'on_sale', format: '2D', startsAt: '2030-01-01T12:00:00.000Z',
      movie: { title: 'Phim thử' }, cinema: { name: 'Rạp Một' }, room: { name: 'P1' },
      seatPrices: [{ seatType: 'standard', amount: 80000 }, { seatType: 'vip', amount: 100000 }],
    }),
    [`GET /showtimes/${SHOWTIME}/seat-map`]: () => ok({ roomId: 'r', seats }),
    [AVAILABILITY]: () => ok({
      showtimeId: SHOWTIME, asOf: serverTime(),
      seats: seats.map(({ id }) => ({ seatId: id, status: taken[id] ?? 'available' })),
    }),
    'GET /combos': () => ok([{ id: 'c1', name: 'Combo Bắp', description: 'Bắp và nước', price: 50000 }]),
    [HOLDS]: ({ body }) => ok(holdOf(body.seatIds), 201),
    [RELEASE]: () => ({ ok: true, status: 204 }),
    [CREATE]: () => ok({
      id: BOOKING, bookingCode: 'ABCDE12345', totalAmount: 210000, paymentExpiresAt: serverTime(600_000),
      seats: [{ label: 'A1' }, { label: 'A2' }],
    }, 201),
    [PAY]: () => ok({ paymentId: 'p', checkoutUrl: 'https://pay.test/checkout', expiresAt: serverTime(600_000) }, 201),
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, { method, headers, body }) => {
    const route = `${method} ${new URL(url).pathname.replace(/^\/api/, '')}`;
    const call = { route, headers, body: body && JSON.parse(body) };
    calls.push(call);
    if (!routes[route]) throw new Error(`Thiếu mock ${route}`);
    return routes[route](call);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  redirectTo.mockReset();
  sessionStorage.clear();
});

describe('BookingPage', () => {
  it('khách vãng lai đi hết luồng từ chọn ghế tới trang thanh toán', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await seatButton('A5'));
    expect(screen.getByText(/Tạm tính/)).toHaveTextContent('100.000');
    await user.click(await seatButton('A5'));
    await holdTwoSeats(user);
    expect(callsTo(HOLDS)[0]).toMatchObject({
      body: { seatIds: ['A1', 'A2'] }, headers: { 'Idempotency-Key': expect.stringMatching(UUID) },
    });
    // Đồng hồ theo giờ máy chủ dù máy khách lệch một giờ.
    expect(screen.getByRole('timer')).toHaveTextContent(/^(10:00|09:5\d)$/);
    expect(screen.getByRole('heading', { name: /Bước 2\/4/ })).toHaveFocus();

    await click(user, 'Xem lại đơn');
    expect(await screen.findByText('Vui lòng nhập họ tên')).toBeInTheDocument();
    await click(user, 'Thêm Combo Bắp');
    await user.type(screen.getByLabelText(/Họ và tên/), 'Lê Bình');
    await user.type(screen.getByLabelText(/Email/), 'Binh@Example.com');
    await user.type(screen.getByLabelText(/Số điện thoại/), '0901 234 567');
    await click(user, 'Xem lại đơn');

    expect((await screen.findByText('Tổng cộng')).parentElement).toHaveTextContent('210.000');
    await click(user, 'Đặt vé');
    expect(await screen.findByText('ABCDE12345')).toBeInTheDocument();
    expect(callsTo(CREATE)).toHaveLength(1);
    expect(callsTo(CREATE)[0]).toMatchObject({
      headers: { 'X-Hold-Token': TOKEN, 'Idempotency-Key': expect.stringMatching(UUID) },
      body: {
        holdId: HOLD, combos: [{ comboId: 'c1', quantity: 1 }],
        contact: { fullName: 'Lê Bình', email: 'binh@example.com', phone: '0901234567' },
      },
    });

    await click(user, 'Thanh toán');
    await waitFor(() => expect(redirectTo).toHaveBeenCalledExactlyOnceWith('https://pay.test/checkout'));
    expect(callsTo(PAY)[0].headers['X-Hold-Token']).toBe(TOKEN);
  });

  it('mất mạng khi giữ ghế thì thử lại bằng đúng Idempotency-Key, đổi ghế thì dùng key mới', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = () => { throw new TypeError('Failed to fetch'); };
    renderPage();
    await user.click(await seatButton('A1'));
    await click(user, 'Giữ ghế và tiếp tục');
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được tới máy chủ');
    await click(user, 'Thử lại');
    await waitFor(() => expect(callsTo(HOLDS)).toHaveLength(2));
    await user.click(await seatButton('A2'));
    await click(user, 'Giữ ghế và tiếp tục');
    await waitFor(() => expect(callsTo(HOLDS)).toHaveLength(3));
    const keys = callsTo(HOLDS).map((call) => call.headers['Idempotency-Key']);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('mất mạng khi tạo đơn thì khóa nội dung và gửi lại cùng key, kể cả sau khi tải lại trang', async () => {
    const user = userEvent.setup();
    const create = routes[CREATE];
    routes[CREATE] = () => { throw new TypeError('Failed to fetch'); };
    const page = renderPage();
    await goToReview(user);
    await click(user, 'Đặt vé');
    await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.queryByRole('button', { name: 'Sửa thông tin' })).not.toBeInTheDocument();
    page.unmount();

    routes[CREATE] = create;
    renderPage();
    await click(user, 'Thử lại');
    await screen.findByText('ABCDE12345');
    const [first, second] = callsTo(CREATE);
    expect(second.headers['Idempotency-Key']).toBe(first.headers['Idempotency-Key']);
    expect(second.body).toEqual(first.body);
  });

  it('bấm hai lần liên tiếp chỉ tạo một đơn', async () => {
    const user = userEvent.setup();
    renderPage();
    await goToReview(user);
    const button = screen.getByRole('button', { name: 'Đặt vé' });
    act(() => {
      button.click();
      button.click();
    });
    await screen.findByText('ABCDE12345');
    expect(callsTo(CREATE)).toHaveLength(1);
  });

  it('SEAT_UNAVAILABLE: tải lại tình trạng và bỏ chọn ghế đã mất', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = () => {
      taken.A1 = 'held';
      return fail(409, 'SEAT_UNAVAILABLE');
    };
    renderPage();
    await user.click(await seatButton('A1'));
    await user.click(await seatButton('A2'));
    await click(user, 'Giữ ghế và tiếp tục');
    expect(await screen.findByText(/Ghế A1 vừa có người giữ/)).toBeInTheDocument();
    expect(screen.getByText('Ghế: A2')).toBeInTheDocument();
  });

  it('tự cập nhật tình trạng khoảng 5 giây một lần khi đang chọn ghế', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await user.click(await seatButton('A1'));
    taken.A1 = 'booked';
    await act(() => vi.advanceTimersByTimeAsync(5_100));
    expect(await screen.findByText(/Ghế A1 vừa có người giữ hoặc đặt/)).toBeInTheDocument();
    expect(await seatButton('A1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('cảnh báo ghế lẻ trước khi gửi nhưng vẫn để máy chủ quyết định', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = () => fail(422, 'ORPHAN_SEAT');
    renderPage();
    await user.click(await seatButton('A2'));
    expect(screen.getByText(/có thể để lại một ghế trống lẻ/)).toBeInTheDocument();
    await click(user, 'Giữ ghế và tiếp tục');
    expect(await screen.findByRole('alert')).toHaveTextContent('để lại một ghế trống lẻ');
  });

  it('RATE_LIMITED: hiện lý do của máy chủ và giữ nguyên lựa chọn', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = () => fail(429, 'RATE_LIMITED', 'Bạn đang giữ quá nhiều lượt ghế');
    renderPage();
    await user.click(await seatButton('A1'));
    await click(user, 'Giữ ghế và tiếp tục');
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đang giữ quá nhiều lượt ghế');
    expect(await seatButton('A1')).toHaveAttribute('aria-pressed', 'true');
  });

  it('hết giờ giữ thì về bước chọn ghế kèm thông báo', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = ({ body }) => ok(holdOf(body.seatIds, 1_500), 201);
    renderPage();
    await holdTwoSeats(user);
    expect(await screen.findByText(/Đã hết thời gian giữ ghế/, {}, { timeout: 4_000 })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /Bước 1\/4/ })).toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });

  it('"Chọn lại ghế" nhả lượt giữ', async () => {
    const user = userEvent.setup();
    renderPage();
    await holdTwoSeats(user);
    await click(user, 'Chọn lại ghế');
    expect(await screen.findByRole('heading', { name: /Bước 1\/4/ })).toBeInTheDocument();
    expect(callsTo(RELEASE)[0].headers['X-Hold-Token']).toBe(TOKEN);
    expect(sessionStorage).toHaveLength(0);
  });

  it.each(['HOLD_EXPIRED', 'INVALID_HOLD_STATE'])('%s khi tạo đơn thì quay lại chọn ghế', async (code) => {
    const user = userEvent.setup();
    routes[CREATE] = () => fail(409, code);
    renderPage();
    await goToReview(user);
    await click(user, 'Đặt vé');
    expect(await screen.findByRole('heading', { name: /Bước 1\/4/ })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng chọn lại ghế');
  });

  it('SHOWTIME_NOT_BOOKABLE: báo suất chiếu không còn nhận đặt vé', async () => {
    const user = userEvent.setup();
    routes[HOLDS] = () => fail(409, 'SHOWTIME_NOT_BOOKABLE');
    renderPage();
    await user.click(await seatButton('A1'));
    await click(user, 'Giữ ghế và tiếp tục');
    expect(await screen.findByRole('alert')).toHaveTextContent('Suất chiếu không còn nhận đặt vé');
  });

  it('thanh toán: SERVICE_UNAVAILABLE cho thử lại, PAYMENT_WINDOW_CLOSED sang trang kết quả', async () => {
    const user = userEvent.setup();
    routes[PAY] = () => fail(503, 'SERVICE_UNAVAILABLE');
    renderPage();
    await goToReview(user);
    await click(user, 'Đặt vé');
    await click(user, 'Thanh toán');
    expect(await screen.findByRole('alert')).toHaveTextContent('tạm gián đoạn');
    routes[PAY] = () => fail(409, 'PAYMENT_WINDOW_CLOSED');
    await click(user, 'Thanh toán');
    expect(await screen.findByText('Trang kết quả')).toBeInTheDocument();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it('tải lại trang thì khôi phục lượt giữ rồi khôi phục đơn', async () => {
    const user = userEvent.setup();
    const first = renderPage();
    await holdTwoSeats(user);
    first.unmount();
    const second = renderPage();
    expect(await screen.findByText('Ghế đã giữ: A1, A2')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Họ và tên/), 'Lê Bình');
    await user.type(screen.getByLabelText(/Email/), 'b@example.com');
    await click(user, 'Xem lại đơn');
    await click(user, 'Đặt vé');
    await screen.findByText('ABCDE12345');
    second.unmount();
    renderPage();
    expect(await screen.findByText('ABCDE12345')).toBeInTheDocument();
    expect(callsTo(HOLDS)).toHaveLength(1);
    expect(callsTo(CREATE)).toHaveLength(1);
  });

  it('điền sẵn thông tin khách đã đăng nhập', async () => {
    auth.current = { user: customer, isInitializing: false };
    const user = userEvent.setup();
    renderPage();
    await holdTwoSeats(user);
    expect(screen.getByLabelText(/Họ và tên/)).toHaveValue('Trần An');
    expect(screen.getByLabelText(/Email/)).toHaveValue('an@example.com');
  });

  it.each(['staff', 'manager', 'admin'])('%s không đặt được vé và được giải thích', (role) => {
    auth.current = { user: { ...customer, role }, isInitializing: false };
    renderPage();
    expect(screen.getByRole('heading', { name: 'Tài khoản nhân viên không đặt được vé' })).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('suất chiếu không tồn tại', async () => {
    routes[`GET /showtimes/${SHOWTIME}`] = () => fail(404, 'NOT_FOUND');
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy suất chiếu' })).toBeInTheDocument();
  });
});
