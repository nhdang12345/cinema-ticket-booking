/* global document */
import { expect, test } from './fixtures.js';

// REQUIREMENTS 3.4: trang khách hàng dùng được ở 360, 768, 1280 px; trang quản trị từ máy tính bảng.
// Có trang mới thì thêm một dòng vào danh sách tương ứng.
const CUSTOMER_WIDTHS = [360, 768, 1280];
const ADMIN_WIDTHS = [768, 1280];

const PAGES = [
  { name: 'trang chủ', path: '/', widths: CUSTOMER_WIDTHS },
  { name: 'đăng nhập', path: '/login', widths: CUSTOMER_WIDTHS },
  { name: 'đăng ký', path: '/register', widths: CUSTOMER_WIDTHS },
  { name: 'xác thực email', path: '/verify-email', widths: CUSTOMER_WIDTHS },
  { name: 'trang 404', path: '/khong-ton-tai', widths: CUSTOMER_WIDTHS },
  { name: 'hồ sơ', path: '/profile', widths: CUSTOMER_WIDTHS, role: 'customer' },
  { name: 'đổi mật khẩu', path: '/change-password', widths: CUSTOMER_WIDTHS, role: 'customer' },
  { name: 'tra cứu vé', path: '/tickets/lookup', widths: CUSTOMER_WIDTHS },
  { name: 'vé của tôi', path: '/me/bookings', widths: CUSTOMER_WIDTHS, role: 'customer' },
  { name: 'tổng quan quản trị', path: '/admin', widths: ADMIN_WIDTHS, role: 'admin' },
  { name: 'soát vé', path: '/admin/check-in', widths: ADMIN_WIDTHS, role: 'staff' },
  { name: 'quản lý người dùng', path: '/admin/users', widths: ADMIN_WIDTHS, role: 'admin' },
];

/** Các phần tử tràn ra ngoài mép phải, để biết ngay cần sửa chỗ nào. Mảng rỗng là đạt. */
function findOverflow(page) {
  return page.evaluate(() => {
    const { clientWidth, scrollWidth } = document.documentElement;
    if (scrollWidth <= clientWidth) return [];
    const culprits = [...document.body.querySelectorAll('*')]
      .filter((element) => element.getBoundingClientRect().right > clientWidth + 1)
      .slice(0, 5)
      .map((element) => `<${element.tagName.toLowerCase()} class="${element.getAttribute('class') ?? ''}">`);
    return [`trang rộng ${scrollWidth}px trên màn hình ${clientWidth}px`, ...culprits];
  });
}

test.describe('Responsive: không cuộn ngang', () => {
  // Test tự đặt kích thước màn hình nên chỉ cần chạy ở một project.
  test.skip(({ isMobile }) => isMobile, 'Đã kiểm tra mọi kích thước ở project desktop');

  for (const { name, path, widths, role } of PAGES) {
    test(`${name} ở ${widths.join(', ')} px`, async ({ page, loginAs }) => {
      if (role) await loginAs(role);
      for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await expect(page.getByRole('main')).not.toBeEmpty();
        expect(await findOverflow(page), `Cuộn ngang ở ${width}px`).toEqual([]);
      }
    });
  }
});
