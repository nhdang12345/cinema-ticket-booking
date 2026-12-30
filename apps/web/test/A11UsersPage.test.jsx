import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';
import { routes } from '@/router.jsx';

const admin = { id: 'admin-1', role: 'admin', fullName: 'Quản trị A11', email: 'admin@example.com' };
const account = { id: 'user-1', role: 'customer', fullName: 'Nguyễn Bình', email: 'binh@example.com', cinemaId: null };
const cinema = { id: '83aa55c5-5e43-4ccc-9a4e-58117ffccd50', name: 'Rạp A11' };
const waitForPage = { timeout: 6000 };

function response(status, body) {
  return { status, ok: status < 400, json: async () => body };
}

function draw(role, handlers = {}) {
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, options) => {
    const url = new URL(input, window.location.origin);
    if (url.pathname.endsWith('/auth/refresh')) {
      return response(200, { accessToken: 'test-token', user: { ...admin, role } });
    }
    const path = url.pathname.replace(/^\/api\//, '/');
    if (!handlers[path]) throw new Error('Unexpected request: ' + url.pathname);
    return handlers[path](url, options);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const memoryRouter = createMemoryRouter(routes, { initialEntries: ['/admin/users'] });

  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider><RouterProvider router={memoryRouter} /></AuthProvider>
    </QueryClientProvider>,
  );

  return fetchMock;
}

afterEach(() => vi.restoreAllMocks());

describe('A11: quản lý người dùng', () => {
  it('chặn manager mở trang và không gọi API danh sách', async () => {
    const fetchMock = draw('manager');

    expect(await screen.findByRole(
      'heading', { name: 'Bạn không có quyền truy cập trang này' }, waitForPage,
    )).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  }, 10000);

  it('đọc đúng trang kế tiếp và không cho chỉnh quyền tài khoản admin', async () => {
    const users = vi.fn((url) => response(200, {
      data: url.searchParams.get('page') === '1' ? [account, admin] : [{ ...account, fullName: 'Người dùng trang hai' }],
      pagination: { total: 21 },
    }));
    draw('admin', {
      '/admin/users': users,
      '/admin/cinemas': () => response(200, { data: [], pagination: { totalPages: 0 } }),
    });

    await screen.findByRole('button', { name: 'Chỉnh quyền cho Nguyễn Bình' }, waitForPage);
    expect(screen.queryByRole('button', { name: 'Chỉnh quyền cho Quản trị A11' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByText('Người dùng trang hai')).toBeInTheDocument();
    expect(users.mock.calls[1][0].searchParams.get('page')).toBe('2');
    expect(users.mock.calls[1][0].searchParams.get('pageSize')).toBe('20');
  }, 10000);

  it('gán rạp ở trang sau và tải lại bảng sau PATCH, rồi bỏ gán khi về customer', async () => {
    const user = userEvent.setup();
    let record = account;
    const save = vi.fn((url, options) => {
      expect(options.method).toBe('PATCH');
      expect(options.headers.Authorization).toBe('Bearer test-token');
      record = { ...record, ...JSON.parse(options.body) };
      return response(200, { data: record });
    });
    const cinemas = vi.fn((url) => response(200, {
      data: url.searchParams.get('page') === '2' ? [cinema] : [],
      pagination: { totalPages: 2 },
    }));
    draw('admin', {
      '/admin/users': () => response(200, { data: [record], pagination: { total: 1 } }),
      '/admin/cinemas': cinemas,
      '/admin/users/user-1/access': save,
    });

    await user.click(await screen.findByRole('button', { name: 'Chỉnh quyền cho Nguyễn Bình' }, waitForPage));
    await user.selectOptions(screen.getByLabelText('Vai trò'), 'staff');
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    await within(screen.getByLabelText('Cụm rạp')).findByRole('option', { name: cinema.name });
    await user.selectOptions(screen.getByLabelText('Cụm rạp'), cinema.id);
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    const row = screen.getByRole('row', { name: /Nguyễn Bình/ });
    expect(await within(row).findByText('Nhân viên')).toBeInTheDocument();
    expect(within(row).getByText(cinema.name)).toBeInTheDocument();
    expect(JSON.parse(save.mock.calls[0][1].body)).toEqual({ role: 'staff', cinemaId: cinema.id });
    expect(cinemas.mock.calls.map(([url]) => url.searchParams.get('page'))).toEqual(['1', '2']);

    const editButton = within(row).getByRole('button', { name: 'Chỉnh quyền cho Nguyễn Bình' });
    await waitFor(() => expect(editButton).toBeEnabled());
    await user.click(editButton);
    await user.selectOptions(screen.getByLabelText('Vai trò'), 'customer');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await within(row).findByText('Chưa gán')).toBeInTheDocument();
    expect(JSON.parse(save.mock.calls[1][1].body)).toEqual({ role: 'customer', cinemaId: null });
  }, 12000);

  it('A13: xác nhận khóa, mở khóa và cập nhật trạng thái trong bảng', async () => {
    const user = userEvent.setup();
    let record = { ...account, lockedAt: null };
    const lock = vi.fn((_url, options) => {
      expect(options.method).toBe('PATCH');
      record = { ...record, lockedAt: '2026-01-01T08:00:00.000Z' };
      return response(204);
    });
    const unlock = vi.fn((_url, options) => {
      expect(options.method).toBe('PATCH');
      record = { ...record, lockedAt: null };
      return response(204);
    });

    draw('admin', {
      '/admin/users': () => response(200, { data: [record, admin], pagination: { total: 2 } }),
      '/admin/cinemas': () => response(200, { data: [], pagination: { totalPages: 0 } }),
      '/admin/users/user-1/lock': lock,
      '/admin/users/user-1/unlock': unlock,
    });

    const lockButton = await screen.findByRole('button', { name: 'Khóa tài khoản Nguyễn Bình' }, waitForPage);
    const adminRow = screen.getByRole('row', { name: /Quản trị A11/ });
    expect(within(adminRow).queryByRole('button', { name: /khóa tài khoản/i })).not.toBeInTheDocument();

    await user.click(lockButton);
    let dialog = await screen.findByRole('alertdialog', { name: 'Khóa tài khoản Nguyễn Bình?' });
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(lock).not.toHaveBeenCalled();

    await user.click(lockButton);
    dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Khóa tài khoản' }));
    const row = screen.getByRole('row', { name: /Nguyễn Bình/ });
    expect(await within(row).findByText('Đã khóa')).toBeInTheDocument();
    expect(lock).toHaveBeenCalledTimes(1);

    const unlockButton = within(row).getByRole('button', { name: 'Mở khóa tài khoản Nguyễn Bình' });
    await waitFor(() => expect(unlockButton).toBeEnabled());
    await user.click(unlockButton);
    expect(await within(row).findByText('Đang mở')).toBeInTheDocument();
    expect(unlock).toHaveBeenCalledTimes(1);
  }, 12000);

  it('A14: áp dụng bộ lọc từ trang 2, làm mới sau mở khóa và xóa bộ lọc', async () => {
    const user = userEvent.setup();
    let record = { ...account, role: 'staff', cinemaId: cinema.id, lockedAt: '2026-01-01T08:00:00.000Z' };
    const list = vi.fn((url) => {
      if (url.searchParams.get('status') === 'locked') {
        const data = record.lockedAt ? [record] : [];
        return response(200, { data, pagination: { total: data.length } });
      }
      return response(200, { data: [record], pagination: { total: 21 } });
    });
    const unlock = vi.fn(() => {
      record = { ...record, lockedAt: null };
      return response(204);
    });

    draw('admin', {
      '/admin/users': list,
      '/admin/cinemas': () => response(200, { data: [cinema], pagination: { totalPages: 1 } }),
      '/admin/users/user-1/unlock': unlock,
    });

    await screen.findByText(account.fullName, {}, waitForPage);
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(list.mock.lastCall[0].searchParams.get('page')).toBe('2'));
    const search = screen.getByRole('searchbox', { name: 'Tên hoặc email' });
    await user.type(search, '  Bình  ');
    await user.selectOptions(screen.getByLabelText('Lọc theo vai trò'), 'staff');
    await user.selectOptions(screen.getByLabelText('Lọc theo cụm rạp'), cinema.id);
    await user.selectOptions(screen.getByLabelText('Lọc theo trạng thái'), 'locked');
    expect(list.mock.lastCall[0].searchParams.has('q')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Áp dụng' }));
    await waitFor(() => {
      const { searchParams } = list.mock.lastCall[0];
      expect(searchParams.get('page')).toBe('1');
      expect(searchParams.get('q')).toBe('Bình');
      expect(searchParams.get('role')).toBe('staff');
      expect(searchParams.get('cinemaId')).toBe(cinema.id);
      expect(searchParams.get('status')).toBe('locked');
    });

    await user.click(await screen.findByRole('button', { name: 'Mở khóa tài khoản Nguyễn Bình' }));
    expect(await screen.findByText('Không tìm thấy người dùng phù hợp')).toBeInTheDocument();
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(list.mock.lastCall[0].searchParams.get('status')).toBe('locked');

    await user.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(search).toHaveValue('');
    await waitFor(() => {
      const { searchParams } = list.mock.lastCall[0];
      expect(searchParams.get('page')).toBe('1');
      expect(searchParams.has('q')).toBe(false);
      expect(searchParams.has('role')).toBe(false);
      expect(searchParams.has('cinemaId')).toBe(false);
      expect(searchParams.has('status')).toBe(false);
    });
    expect(await screen.findByText(account.fullName)).toBeInTheDocument();
  }, 12000);
});
