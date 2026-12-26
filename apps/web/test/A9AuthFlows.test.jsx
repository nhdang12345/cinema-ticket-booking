import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/features/auth/AuthContext.jsx';
import ChangePasswordPage from '@/pages/auth/ChangePasswordPage.jsx';
import LoginPage from '@/pages/auth/LoginPage.jsx';
import ProfilePage from '@/pages/auth/ProfilePage.jsx';
import RegisterPage from '@/pages/auth/RegisterPage.jsx';

const account = { id: 'user-1', fullName: 'Nguyễn Văn A', email: 'user@example.com' };
const session = { accessToken: 'test-access-token', user: account };
const noSession = { error: { code: 'UNAUTHORIZED', message: 'Chưa đăng nhập' } };

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function mockAuth(handlers, activeSession) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const action = String(url).split('/').at(-1);
    if (handlers[action]) return handlers[action](options);
    if (action === 'refresh') {
      return activeSession ? response(200, activeSession) : response(401, noSession);
    }
    throw new Error('Unexpected request: ' + action);
  });
}

function LoginDestination() {
  const { isAuthenticated } = useAuth();
  return <p>{isAuthenticated ? 'Phiên còn hoạt động' : 'Đăng nhập lại'}</p>;
}

function renderAuth(path, element, extraRoutes) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path={path.split('#')[0]} element={element} />
          {extraRoutes}
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('A9: luồng tài khoản', () => {
  it('đăng nhập staff chuyển về trang chủ khi chưa có trang soát vé', async () => {
    const user = userEvent.setup();
    mockAuth({ login: () => response(200, { ...session, user: { ...account, role: 'staff' } }) });
    renderAuth('/login', <LoginPage />, <Route path="/" element={<p>Trang chủ</p>} />);

    await user.type(screen.getByLabelText(/^Email/), account.email);
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Trang chủ')).toBeInTheDocument();
  });

  it('chặn mật khẩu đăng ký vượt quá 72 byte UTF-8', async () => {
    const user = userEvent.setup();
    const register = vi.fn();
    mockAuth({ register });
    renderAuth('/register', <RegisterPage />);

    await user.type(screen.getByLabelText(/^Họ và tên/), account.fullName);
    await user.type(screen.getByLabelText(/^Email/), account.email);
    const password = screen.getByLabelText(/^Mật khẩu/);
    const confirmation = screen.getByLabelText(/^Xác nhận mật khẩu/);
    const longPassword = 'ắ'.repeat(25);
    await user.type(password, longPassword);
    await user.type(confirmation, longPassword);
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));
    expect(await screen.findByText('Mật khẩu tối đa 72 byte UTF-8')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('tải lại hồ sơ một lần bằng token mới khi GET me trả 401', async () => {
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session))
      .mockReturnValueOnce(response(200, { ...session, accessToken: 'new-access-token' }));
    const me = vi.fn()
      .mockReturnValueOnce(response(401, noSession))
      .mockReturnValueOnce(response(200, {
        user: { ...account, fullName: 'Tên cập nhật', emailVerifiedAt: '2026-12-24T00:00:00Z' },
      }));
    mockAuth({ me, refresh });
    renderAuth('/profile', <ProfilePage />);

    expect(await screen.findByText('Tên cập nhật')).toBeInTheDocument();
    expect(screen.getByText('Đã xác thực')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đổi mật khẩu' })).toHaveAttribute('href', '/change-password');
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(me.mock.calls.map(([options]) => options.headers.Authorization))
      .toEqual(['Bearer test-access-token', 'Bearer new-access-token']);
    expect(me).toHaveBeenLastCalledWith(expect.objectContaining({ method: 'GET' }));
  });

  it('đổi mật khẩu, giữ form khi backend báo lỗi và xóa phiên khi thành công', async () => {
    const user = userEvent.setup();
    const refresh = vi.fn()
      .mockReturnValueOnce(response(200, session))
      .mockReturnValueOnce(response(200, { ...session, accessToken: 'new-access-token' }));
    const change = vi.fn()
      .mockReturnValueOnce(response(400, { error: { message: 'Mật khẩu hiện tại không đúng' } }))
      .mockReturnValueOnce(response(401, noSession))
      .mockReturnValueOnce(response(204));
    mockAuth({ 'change-password': change, refresh });
    renderAuth('/change-password', <ChangePasswordPage />, <Route path="/login" element={<LoginDestination />} />);

    await user.type(await screen.findByLabelText(/^Mật khẩu hiện tại/), 'OldPassword123');
    await user.type(screen.getByLabelText(/^Mật khẩu mới/), 'NewPassword123');
    const confirmation = screen.getByLabelText(/^Xác nhận mật khẩu mới/);
    await user.type(confirmation, 'Different123');
    const submit = screen.getByRole('button', { name: 'Đổi mật khẩu' });
    await user.click(submit);
    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
    expect(change).not.toHaveBeenCalled();

    await user.clear(confirmation);
    await user.type(confirmation, 'NewPassword123');
    await user.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu hiện tại không đúng');
    expect(refresh).toHaveBeenCalledTimes(1);

    await user.click(submit);
    expect(await screen.findByText('Đăng nhập lại')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(change.mock.calls.map(([options]) => options.headers.Authorization))
      .toEqual(['Bearer test-access-token', 'Bearer test-access-token', 'Bearer new-access-token']);
    expect(change).toHaveBeenLastCalledWith(expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer new-access-token' }),
      body: JSON.stringify({ currentPassword: 'OldPassword123', newPassword: 'NewPassword123' }),
    }));
  });
});
