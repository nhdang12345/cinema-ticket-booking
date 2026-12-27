import { test, expect } from './fixtures.js';

// Cần D2 (notification) + A2 (xác thực email) đã merge. Email đi qua Mailpit trong Docker Compose.
const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';
const PASSWORD = 'Password@123';

/** Chờ notification gửi email rồi lấy token #token=... trong nội dung text. */
async function waitForVerificationHash(request, email) {
  let hash = null;
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${email}"` } });
        if (!search.ok()) return null;
        const { messages = [] } = await search.json();
        if (messages.length === 0) return null;
        const message = await (await request.get(`${MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json();
        const link = message.Text?.match(/https?:\/\/\S+#token=[\w-]+/)?.[0];
        hash = link ? new URL(link).hash : null;
        return hash;
      },
      { timeout: 20_000, message: `Không thấy email xác thực gửi tới ${email}` },
    )
    .not.toBeNull();
  return hash;
}

test.describe('Xác thực email', () => {
  test('đăng ký, nhận email, xác thực rồi xem hồ sơ sau đăng nhập', async ({ page, request, expectAccessible }, testInfo) => {
    const email = `e2e-${testInfo.project.name}-${Date.now()}@cinema.local`;

    await page.goto('/register');
    await page.getByLabel('Họ và tên').fill('Khách E2E');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/^Mật khẩu/).fill(PASSWORD);
    await page.getByLabel('Xác nhận mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng ký' }).click();
    await expect(page.getByRole('heading', { name: 'Kiểm tra email của bạn' })).toBeVisible();

    // Mở bằng baseURL của E2E vì WEB_BASE_URL trong .env có thể trỏ cổng dev 5173
    const hash = await waitForVerificationHash(request, email);
    await page.goto(`/verify-email${hash}`);
    await expect(page.getByRole('heading', { name: 'Email đã được xác thực' })).toBeVisible();
    await expect(page).toHaveURL(/\/verify-email$/);
    await expectAccessible();

    // Bấm lại link cũ: idempotent. Rời trang trước để goto tải lại thật,
    // vì chỉ đổi #hash trên cùng URL thì trình duyệt không tải lại trang.
    await page.goto('/');
    await page.goto(`/verify-email${hash}`);
    await expect(page.getByRole('heading', { name: 'Email đã được xác thực trước đó' })).toBeVisible();

    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Mật khẩu').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/profile');
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByText('Hồ sơ cá nhân', { exact: true })).toBeVisible();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    await expect(page.getByText('Đã xác thực', { exact: true })).toBeVisible();
  });

  test('link sai hiện thông báo và form gửi lại', async ({ page, expectAccessible }) => {
    await page.goto('/verify-email#token=khong-hop-le');
    await expect(page.getByRole('heading', { name: 'Liên kết không hợp lệ hoặc đã hết hạn' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gửi lại email xác thực' })).toBeVisible();
    await expectAccessible();
  });
});
