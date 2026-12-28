import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage.jsx';

function renderRoute(path) {
  const router = createMemoryRouter([
    { path: '/forgot-password', Component: ForgotPasswordPage },
    { path: '/reset-password', Component: ResetPasswordPage },
    { path: '/login', element: <h1>Đăng nhập</h1> },
  ], { initialEntries: [path] });
  render(<AuthProvider><RouterProvider router={router} /></AuthProvider>);
  return router;
}

function mockApi(handlers) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const endpoint = new URL(url, window.location.origin).pathname.split('/').at(-1);
    if (endpoint === 'refresh') return { ok: false, status: 401, json: async () => ({}) };
    if (!handlers[endpoint]) throw new Error('Unexpected request: ' + endpoint);
    return handlers[endpoint](options);
  });
}

const token = 'a'.repeat(43);

afterEach(() => vi.restoreAllMocks());

describe('quên và đặt lại mật khẩu', () => {
  it('hiển thị phản hồi chung sau khi gửi email', async () => {
    const user = userEvent.setup();
    const message = 'Nếu email đủ điều kiện, bạn sẽ nhận được liên kết đặt lại mật khẩu.';
    const forgot = vi.fn(() => ({ ok: true, status: 202, json: async () => ({ message }) }));
    mockApi({ 'forgot-password': forgot });
    renderRoute('/forgot-password');

    await user.type(screen.getByLabelText(/^Email/), 'person@example.test');
    await user.click(screen.getByRole('button', { name: 'Gửi liên kết đặt lại' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Nếu email này đã đăng ký và xác thực, bạn sẽ nhận được liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư đến và thư rác.',
    );
    expect(JSON.parse(forgot.mock.lastCall[0].body)).toEqual({ email: 'person@example.test' });
  });

  it('xóa token khỏi URL, xác nhận mật khẩu và về trang đăng nhập khi thành công', async () => {
    const user = userEvent.setup();
    const reset = vi.fn(() => ({ ok: true, status: 204 }));
    mockApi({ 'reset-password': reset });
    const router = renderRoute(`/reset-password#token=${token}`);
    await waitFor(() => expect(router.state.location.hash).toBe(''));

    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'NewPassword@456');
    const confirmation = screen.getByLabelText(/^Xác nhận mật khẩu mới/);
    await user.type(confirmation, 'WrongPassword@456');
    await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
    expect(reset).not.toHaveBeenCalled();

    await user.clear(confirmation);
    await user.type(confirmation, 'NewPassword@456');
    await user.click(screen.getByRole('button', { name: 'Đặt lại mật khẩu' }));
    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(JSON.parse(reset.mock.lastCall[0].body))
      .toEqual({ token, newPassword: 'NewPassword@456' });
  });

  it('cho yêu cầu link mới khi mở trang mà thiếu token', () => {
    mockApi({});
    renderRoute('/reset-password');

    expect(screen.getByRole('alert')).toHaveTextContent('Liên kết không hợp lệ hoặc đã hết hạn.');
    expect(screen.getByRole('link', { name: 'Yêu cầu liên kết mới' }))
      .toHaveAttribute('href', '/forgot-password');
  });
});
