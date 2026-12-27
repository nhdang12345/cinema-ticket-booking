import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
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
