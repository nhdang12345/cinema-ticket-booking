import { expect, test } from './fixtures.js';

test.describe('Kiểm tra cơ bản', () => {
  test('trang chủ mở được và đạt chuẩn trợ năng', async ({ page, expectAccessible }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectAccessible();
  });

  test('đường dẫn không tồn tại hiển thị trang 404', async ({ page }) => {
    await page.goto('/khong-ton-tai');
    await expect(page.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeVisible();
  });

    test('dùng được bằng bàn phím: Tab đầu tiên vào link "Bỏ qua tới nội dung chính"', async ({
    page,
  }) => {
    await page.goto('/');
    const skipLink = page.getByRole('link', { name: 'Bỏ qua tới nội dung chính' });
    // Đợi React hiển thị xong layout rồi mới nhấn Tab
    await expect(skipLink).toBeAttached();
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
  });
});