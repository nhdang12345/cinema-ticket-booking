import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CheckInPage from '@/pages/admin/CheckInPage.jsx';

const authState = vi.hoisted(() => ({ user: null, isInitializing: false }));
vi.mock('@/features/auth/AuthContext.jsx', () => ({ useAuth: () => authState }));

const TOKEN = 'q'.repeat(43);
const showtime = {
  id: 's1', movieTitle: 'Phim A', cinemaName: 'Rạp A', roomName: 'Phòng 1', format: '2D',
  startsAt: '2026-12-27T12:30:00.000Z', endsAt: '2026-12-27T14:30:00.000Z',
};
const attendees = {
  data: [{ ticketId: 't1', seatLabel: 'A1', guestName: 'Nguyễn Văn A', status: 'issued', checkedInAt: null }],
  pagination: { page: 1, pageSize: 20, total: 45, totalPages: 3 },
};
const json = (status, body) => new Response(JSON.stringify(body), { status });
const success = () => json(200, {
  data: { ticketId: 't1', seatLabel: 'A1', status: 'checked_in', checkedInAt: '2026-12-27T12:00:00.000Z' },
});
const failure = (status, code) => () => json(status, { error: { code, message: 'Lỗi' } });

let checkIn;
beforeEach(() => {
  authState.user = { id: 'u1', role: 'staff' };
  checkIn = success;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/check-ins')) return checkIn();
    if (pathname.endsWith('/attendees')) return json(200, attendees);
    return json(200, { data: [showtime] });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete navigator.mediaDevices;
});

const calls = (suffix) => fetch.mock.calls.filter(([url]) => new URL(url).pathname.endsWith(suffix));

function renderPage(url = '/admin/check-in?showtimeId=s1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <CheckInPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const findInput = () => screen.findByRole('textbox', { name: 'Mã QR trên vé' });

describe('CheckInPage', () => {
  it('khách hàng thấy thông báo không có quyền, không gọi API', () => {
    authState.user = { id: 'u2', role: 'customer' };
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Bạn không có quyền soát vé');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('chọn suất, soát bằng Enter: báo thành công, xóa ô nhập, giữ focus, tải lại danh sách', async () => {
    const user = userEvent.setup();
    renderPage('/admin/check-in');
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Suất chiếu' }), 's1');
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    const before = calls('/attendees').length;

    const input = await findInput();
    await user.type(input, `${TOKEN}{Enter}`);

    expect(await screen.findByText('Soát vé thành công')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ghế A1');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(document.body.innerHTML).not.toContain(TOKEN);
    expect(JSON.parse(calls('/check-ins')[0][1].body)).toEqual({ qrToken: TOKEN });
    await waitFor(() => expect(calls('/attendees').length).toBeGreaterThan(before));
  });

  it.each([
    [409, 'TICKET_ALREADY_CHECKED_IN', 'Vé đã được soát trước đó'],
    [409, 'TICKET_NOT_VALID', 'Vé không hợp lệ'],
    [404, 'NOT_FOUND', 'Không tìm thấy vé'],
    [500, 'INTERNAL', 'Chưa soát được vé'],
  ])('%i %s hiển thị "%s"', async (status, code, title) => {
    const user = userEvent.setup();
    checkIn = failure(status, code);
    renderPage();
    await user.type(await findInput(), `${TOKEN}{Enter}`);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(title));
  });

  it('mã sai định dạng bị từ chối mà không gọi API', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(await findInput(), 'abc{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('Vé không hợp lệ');
    expect(calls('/check-ins')).toHaveLength(0);
  });

  it('bỏ qua lần quét trùng khi yêu cầu trước chưa xong', async () => {
    const user = userEvent.setup();
    let finish;
    checkIn = () => new Promise((resolve) => { finish = () => resolve(success()); });
    renderPage();
    const input = await findInput();
    await user.type(input, `${TOKEN}{Enter}`);
    await user.type(input, `${TOKEN}{Enter}`);
    expect(calls('/check-ins')).toHaveLength(1);
    expect(input).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Suất chiếu' })).toBeDisabled();
    await act(async () => finish());
    expect(await screen.findByText('Soát vé thành công')).toBeInTheDocument();
  });

  it('lọc và phân trang danh sách khách', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Nguyễn Văn A');
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(calls('/attendees').at(-1)[0]).toContain('page=2'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Trạng thái vé' }), 'checked_in');
    await waitFor(() => {
      const params = Object.fromEntries(new URL(calls('/attendees').at(-1)[0]).searchParams);
      expect(params).toEqual({ page: '1', pageSize: '20', status: 'checked_in' });
    });
  });

  it('ẩn nút camera khi trình duyệt không hỗ trợ', async () => {
    renderPage();
    await findInput();
    expect(screen.queryByRole('button', { name: 'Quét bằng camera' })).not.toBeInTheDocument();
  });

  it('quét bằng camera một lần cho mỗi vé và tắt camera khi rời trang', async () => {
    const user = userEvent.setup();
    const stop = vi.fn();
    const detect = vi.fn(async () => [{ rawValue: TOKEN }]);
    vi.stubGlobal('BarcodeDetector', class { detect = detect; });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
    });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();

    const { unmount } = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Quét bằng camera' }));
    expect(await screen.findByText('Soát vé thành công')).toBeInTheDocument();
    await waitFor(() => expect(detect.mock.calls.length).toBeGreaterThan(2), { timeout: 2000 });
    expect(calls('/check-ins')).toHaveLength(1);
    expect(stop).not.toHaveBeenCalled();
    unmount();
    expect(stop).toHaveBeenCalledOnce();
  });
});
