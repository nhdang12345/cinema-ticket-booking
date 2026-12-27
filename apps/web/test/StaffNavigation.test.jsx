import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '@/router.jsx';

const authState = vi.hoisted(() => ({ user: null, isAuthenticated: true, isInitializing: false }));
vi.mock('@/features/auth/AuthContext.jsx', () => ({ useAuth: () => authState }));

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ data: [] })));
});
afterEach(() => vi.restoreAllMocks());

function renderAs(role, path) {
  authState.user = { id: 'u1', role, fullName: 'Nguyễn Văn A' };
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const findCheckInHeading = () => screen.findByRole('heading', { name: 'Soát vé' }, { timeout: 5000 });

describe('Đường tới trang soát vé', () => {
  it('staff bấm "Soát vé" ở trang khách hàng thì mở được trang soát vé', async () => {
    const router = renderAs('staff', '/tickets/lookup');

    await userEvent.click(await screen.findByRole('link', { name: 'Soát vé' }, { timeout: 5000 }));

    expect(await findCheckInHeading()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/check-in');
  });

  it.each(['admin', 'manager'])('%s vào được trang soát vé', async (role) => {
    renderAs(role, '/admin/check-in');
    expect(await findCheckInHeading()).toBeInTheDocument();
  });

  it('khách hàng không thấy liên kết và bị chặn ở trang soát vé', async () => {
    renderAs('customer', '/admin/check-in');
    expect(await screen.findByRole('heading', { name: 'Bạn không có quyền truy cập trang này' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Soát vé' })).toBeNull();
  });

  it.each([
    ['staff', 'Đến trang soát vé', '/admin/check-in'],
    ['manager', 'Về trang quản trị', '/admin'],
  ])('trang đặt vé dẫn %s tới trang họ được vào', async (role, name, href) => {
    renderAs(role, '/booking/s1');
    expect(await screen.findByRole('link', { name }, { timeout: 5000 })).toHaveAttribute('href', href);
  });
});
