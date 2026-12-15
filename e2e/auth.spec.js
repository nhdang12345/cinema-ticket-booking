import { test, expect, DEMO_ACCOUNTS } from './fixtures.js';

test.describe('Đăng nhập và phiên', () => {
  test('trang đăng nhập đạt chuẩn trợ năng', async ({ page, expectAccessible }) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible();
    await expectAccessible();
  });

  test('admin đăng nhập vào trang quản trị và F5 vẫn giữ phiên', async ({ page, loginAs }) => {
    await loginAs('admin');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Tổng quan' })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  });

  test('khách hàng đăng xuất thì F5 không tự đăng nhập lại', async ({ page, loginAs }) => {
    await loginAs('customer');
    await expect(page).toHaveURL(/\/$/);

    const logoutButton = page.getByRole('button', { name: 'Đăng xuất' });
    await expect(logoutButton).toBeVisible();
    const logoutResponse = page.waitForResponse((res) => res.url().endsWith('/api/auth/logout'));
    await logoutButton.click();
    expect((await logoutResponse).status()).toBe(204);

    await page.reload();
    await expect(page.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
  });

  test('sai mật khẩu hiển thị lỗi và vẫn ở trang đăng nhập', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(DEMO_ACCOUNTS.customer.email);
    await page.getByLabel('Mật khẩu').fill('SaiMatKhau123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();

    // 401 sai mật khẩu, hoặc 429 nếu chạy lại nhiều lần: cả hai đều phải hiện thông báo lỗi
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});