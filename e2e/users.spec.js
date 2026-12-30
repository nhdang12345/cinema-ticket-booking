import { expect, test } from './fixtures.js';

test('admin khóa rồi mở khóa tài khoản quản lý rạp', async ({ page, browser, isMobile, loginAs, expectAccessible }) => {
  test.skip(isMobile, 'Trang quản trị dùng từ máy tính bảng trở lên');
  await loginAs('admin');
  await page.goto('/admin/users');
  const row = page.getByRole('row').filter({ hasText: 'manager.b@cinema.local' });
  const lock = row.getByRole('button', { name: /^Khóa tài khoản/ });
  const unlock = row.getByRole('button', { name: /^Mở khóa tài khoản/ });
  await expect(lock).toBeVisible();
  await expectAccessible();

  await lock.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expectAccessible();
  await dialog.getByRole('button', { name: 'Khóa tài khoản' }).click();

  try {
    await expect(row).toContainText('Đã khóa');
    const context = await browser.newContext();
    const locked = await context.newPage();
    await locked.goto('/login');
    await locked.getByLabel('Email').fill('manager.b@cinema.local');
    await locked.getByLabel('Mật khẩu').fill('Demo@1234');
    await locked.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(locked.getByRole('alert')).toContainText('Tài khoản đã bị khóa');
    await context.close();
  } finally {
    // Trả lại trạng thái để test khác vẫn dùng được tài khoản này.
    await unlock.click();
    await expect(row).toContainText('Đang mở');
  }
});
