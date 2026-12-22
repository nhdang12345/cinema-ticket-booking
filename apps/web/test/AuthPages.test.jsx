import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';
import LoginPage from '@/pages/auth/LoginPage.jsx';
import RegisterPage from '@/pages/auth/RegisterPage.jsx';

describe('Auth pages', () => {
  it('LoginPage hiển thị lỗi validation khi submit rỗng và hiển thị lỗi từ server khi đăng nhập thất bại', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/refresh')) {
        return { ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'No session' } }) };
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng' } }),
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByText('Email không hợp lệ')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Email/), 'admin@cinema.local');
    await user.type(screen.getByLabelText(/Mật khẩu/), 'WrongPass');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Email hoặc mật khẩu không đúng')).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it('RegisterPage kiểm tra mật khẩu xác nhận không khớp', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <RegisterPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Họ và tên/), 'Nguyễn Văn A');
    await user.type(screen.getByLabelText(/Email/), 'a@cinema.local');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'Password123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/), 'KhacNhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));

    expect(await screen.findByText('Mật khẩu xác nhận không khớp')).toBeInTheDocument();
  });
});
