import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';
import { routes } from '@/router.jsx';

vi.mock('@/pages/admin/DashboardPage.jsx', () => ({
  default: () => <h1>Tổng quan quản trị</h1>,
}));

const account = { id: 'user-1', fullName: 'Nguyễn Văn A', email: 'user@example.com' };
const unauthorized = { error: { code: 'UNAUTHORIZED', message: 'Phiên đã hết hạn' } };
const session = (role, accessToken = 'old-token') => ({ accessToken, user: { ...account, role } });
const response = (status, body) => ({
  status, ok: status < 400, json: async () => body,
});

function mockAuth(refresh, handlers = {}) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const { pathname } = new URL(url, window.location.origin);
    if (pathname.endsWith('/me/bookings')) return response(200, { data: [] });
    const action = pathname.split('/').at(-1);
    if (action === 'refresh') return refresh(options);
    if (!handlers[action]) throw new Error('Unexpected request: ' + action);
    return handlers[action](options);
  });
}

function renderRoute(path) {
  const memoryRouter = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={memoryRouter} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return memoryRouter;
}

afterEach(() => vi.restoreAllMocks());

describe('A10: bảo vệ route và làm mới phiên', () => {
  it.each(['/admin', '/profile', '/change-password'])('chuyển khách chưa đăng nhập từ %s về login', async (path) => {
    mockAuth(() => response(401, unauthorized));
    const current = renderRoute(path);
    await waitFor(() => {
      expect(current.state.location.pathname).toBe('/login');
      expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument();
    }, { timeout: 6000 });
  }, 8000);

  it.each(['customer', 'staff'])('chặn role %s ở dashboard quản trị', async (role) => {
    mockAuth(() => response(200, session(role)));
    renderRoute('/admin');
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập trang này' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tổng quan quản trị' })).toBeNull();
  });

  it.each(['admin', 'manager'])('hiện dashboard cho %s sau khi khôi phục phiên', async (role) => {
    const refresh = Promise.withResolvers();
    mockAuth(() => refresh.promise);
    const current = renderRoute('/admin');

    expect(await screen.findByRole('status')).toHaveTextContent('Đang kiểm tra phiên đăng nhập');
    expect(current.state.location.pathname).toBe('/admin');
    await act(async () => refresh.resolve(response(200, session(role))));
    expect(await screen.findByRole('heading', { name: 'Tổng quan quản trị' })).toBeInTheDocument();
  });

  it('chuyển về login nếu phiên không thể làm mới khi tải hồ sơ', async () => {
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session('customer')))
      .mockReturnValueOnce(response(401, unauthorized));
    const me = vi.fn(() => response(401, unauthorized));
    mockAuth(refresh, { me });
    const current = renderRoute('/profile');

    await waitFor(() => expect(current.state.location.pathname).toBe('/login'));
    expect(me).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('giới hạn một lần retry khi GET me vẫn trả 401 sau refresh', async () => {
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session('customer')))
      .mockReturnValueOnce(response(200, session('customer', 'new-token')));
    const me = vi.fn(() => response(401, unauthorized));
    mockAuth(refresh, { me });
    renderRoute('/profile');

    expect(await screen.findByRole('alert')).toHaveTextContent('Phiên đã hết hạn');
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(me).toHaveBeenCalledTimes(2);
  });
});

describe('A16: đăng xuất mọi thiết bị từ hồ sơ', () => {
  const buttonName = 'Đăng xuất mọi thiết bị';
  const waitForPage = { timeout: 6000 };

  it('giữ phiên và không gọi API khi người dùng hủy xác nhận', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const logoutAll = vi.fn();
    mockAuth(() => response(200, session('customer')), {
      me: () => response(200, { user: account }),
      'logout-all': logoutAll,
    });
    const current = renderRoute('/profile');

    await user.click(await screen.findByRole('button', { name: buttonName }, waitForPage));

    expect(logoutAll).not.toHaveBeenCalled();
    expect(current.state.location.pathname).toBe('/profile');
  }, 12000);

  it('hiển thị lỗi và giữ trang hồ sơ khi API chưa thu hồi được phiên', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const logoutAll = vi.fn(() => response(500, {
      error: { message: 'Không thể thu hồi phiên' },
    }));
    mockAuth(() => response(200, session('customer')), {
      me: () => response(200, { user: account }),
      'logout-all': logoutAll,
    });
    const current = renderRoute('/profile');

    await user.click(await screen.findByRole('button', { name: buttonName }, waitForPage));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể thu hồi phiên');
    expect(current.state.location.pathname).toBe('/profile');
    expect(screen.getByRole('button', { name: buttonName })).toBeEnabled();
  }, 12000);

  it('refresh khi gặp 401 rồi đăng xuất bằng access token mới', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session('customer')))
      .mockReturnValueOnce(response(200, session('customer', 'new-token')));
    const logoutAll = vi.fn()
      .mockReturnValueOnce(response(401, unauthorized))
      .mockReturnValueOnce(response(204));
    mockAuth(refresh, {
      me: () => response(200, { user: account }),
      'logout-all': logoutAll,
    });
    const current = renderRoute('/profile');

    await user.click(await screen.findByRole('button', { name: buttonName }, waitForPage));
    await waitFor(() => {
      expect(current.state.location.pathname).toBe('/login');
    }, waitForPage);

    expect(refresh).toHaveBeenCalledTimes(2);
    expect(logoutAll).toHaveBeenCalledTimes(2);
    expect(logoutAll.mock.calls.map(([options]) => options.headers.Authorization))
      .toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(logoutAll).toHaveBeenLastCalledWith(expect.objectContaining({
      method: 'POST',
      credentials: 'include',
    }));

    await act(async () => current.navigate('/profile'));
    expect(current.state.location.pathname).toBe('/login');
  }, 12000);

  it('chờ lần refresh đang chạy trước khi xóa phiên sau phản hồi 204', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const pendingRefresh = Promise.withResolvers();
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session('customer')))
      .mockReturnValueOnce(pendingRefresh.promise);
    const me = vi.fn()
      .mockReturnValueOnce(response(401, unauthorized))
      .mockReturnValueOnce(response(200, { user: account }));
    const logoutAll = vi.fn(() => response(204));
    mockAuth(refresh, { me, 'logout-all': logoutAll });
    const current = renderRoute('/profile');

    try {
      const button = await screen.findByRole('button', { name: buttonName }, waitForPage);
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2), waitForPage);
      await user.click(button);

      expect(logoutAll).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: 'Đang đăng xuất…' })).toBeDisabled();
      expect(current.state.location.pathname).toBe('/profile');
    } finally {
      await act(async () => pendingRefresh.resolve(response(200, session('customer', 'late-token'))));
    }

    await waitFor(() => {
      expect(current.state.location.pathname).toBe('/login');
    }, waitForPage);
    await act(async () => current.navigate('/profile'));
    expect(current.state.location.pathname).toBe('/login');
  }, 12000);
});
