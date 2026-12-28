import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';
import RegisterPage from '@/pages/auth/RegisterPage.jsx';
import VerifyEmailPage from '@/pages/auth/VerifyEmailPage.jsx';

afterEach(() => vi.restoreAllMocks());

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

/** Mock fetch theo đuôi URL; trả về spy để kiểm tra request đã gửi. */
function mockApi(routes) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const match = Object.keys(routes).find((path) => String(url).endsWith(path));
    if (!match) return json(401, { error: { code: 'UNAUTHORIZED', message: 'No session' } });
    return routes[match]();
  });
}

const bodyOf = (spy, path) => {
  const call = spy.mock.calls.find(([url]) => String(url).endsWith(path));
  return call && JSON.parse(call[1].body);
};

function LocationProbe() {
  const { pathname, hash } = useLocation();
  return <output data-testid="location">{pathname + hash}</output>;
}

function renderVerify(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/verify-email" element={<><VerifyEmailPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('VerifyEmailPage', () => {
  it('gửi token trong #token=, báo thành công và xóa token khỏi URL', async () => {
    const fetch = mockApi({ '/auth/verify-email': () => json(200, { verified: true, alreadyVerified: false }) });
    renderVerify('/verify-email#token=abc_123');

    expect(await screen.findByRole('heading', { name: 'Email đã được xác thực' })).toBeInTheDocument();
    expect(bodyOf(fetch, '/auth/verify-email')).toEqual({ token: 'abc_123' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/verify-email$/);
    expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login');
  });

  it('báo đã xác thực trước đó khi bấm lại link cũ', async () => {
    mockApi({ '/auth/verify-email': () => json(200, { verified: true, alreadyVerified: true }) });
    renderVerify('/verify-email#token=old');
    expect(await screen.findByRole('heading', { name: 'Email đã được xác thực trước đó' })).toBeInTheDocument();
  });

  it('link hết hạn hiện form gửi lại và gửi đúng email', async () => {
    const user = userEvent.setup();
    const fetch = mockApi({
      '/auth/verify-email': () => json(400, {
        error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'Liên kết xác thực không hợp lệ hoặc đã hết hạn' },
      }),
      '/auth/resend-verification': () => json(200, { message: 'Nếu email tồn tại và chưa xác thực, hệ thống đã gửi lại liên kết xác thực.' }),
    });
    renderVerify('/verify-email#token=expired');

    expect(await screen.findByRole('heading', { name: 'Liên kết không hợp lệ hoặc đã hết hạn' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Email đã đăng ký/), 'guest@cinema.local');
    await user.click(screen.getByRole('button', { name: 'Gửi lại email xác thực' }));

    expect(await screen.findByText(/Đã nhận yêu cầu gửi lại/)).toBeInTheDocument();
    expect(bodyOf(fetch, '/auth/resend-verification')).toEqual({ email: 'guest@cinema.local' });
  });

  it('không có token thì không gọi API và hiện form gửi lại', async () => {
    const fetch = mockApi({});
    renderVerify('/verify-email');
    expect(screen.getByRole('heading', { name: 'Thiếu liên kết xác thực' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi lại email xác thực' })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('lỗi mạng cho phép thử lại', async () => {
    const user = userEvent.setup();
    let calls = 0;
    mockApi({
      '/auth/verify-email': () => (++calls === 1
        ? json(503, { error: { code: 'INTERNAL_ERROR', message: 'Đã có lỗi xảy ra' } })
        : json(200, { verified: true, alreadyVerified: false })),
    });
    renderVerify('/verify-email#token=retry');

    await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Email đã được xác thực' })).toBeInTheDocument();
  });
});

describe('RegisterPage sau khi đăng ký', () => {
  async function submitRegister(emailSent) {
    const user = userEvent.setup();
    const fetch = mockApi({
      '/auth/register': () => json(201, { user: { email: 'new@cinema.local' }, emailSent }),
      '/auth/resend-verification': () => json(200, {}),
    });
    render(
      <MemoryRouter>
        <AuthProvider>
          <RegisterPage />
        </AuthProvider>
      </MemoryRouter>,
    );
    await user.type(screen.getByLabelText(/Họ và tên/), 'Nguyễn Văn A');
    await user.type(screen.getByLabelText(/^Email/), 'new@cinema.local');
    await user.type(screen.getByLabelText(/^Mật khẩu/), 'Password123');
    await user.type(screen.getByLabelText(/Xác nhận mật khẩu/), 'Password123');
    await user.click(screen.getByRole('button', { name: 'Đăng ký' }));
    return { user, fetch };
  }

  it.each([true, false])('cho gửi lại đúng email sau đăng ký (emailSent=%s)', async (emailSent) => {
    const { user, fetch } = await submitRegister(emailSent);

    expect(await screen.findByRole('heading', {
      name: emailSent ? 'Kiểm tra email của bạn' : 'Chưa gửi được email xác thực',
    })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('new@cinema.local');
    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Gửi lại email xác thực' }));
    expect(await screen.findByText(/Đã nhận yêu cầu gửi lại/)).toBeInTheDocument();
    expect(bodyOf(fetch, '/auth/resend-verification')).toEqual({ email: 'new@cinema.local' });
  });
});
