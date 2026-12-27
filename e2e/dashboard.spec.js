import {
  BACKGROUND_TIMEOUT, bookAndPay, fillContact, holdSeats, openSeatMap, test, uniqueEmail,
} from './booking-helpers.js';
import { expect } from './fixtures.js';
import { formatVND } from '../apps/web/src/lib/format.js';

const kpi = (page, label) => page.locator('dl > div').filter({ hasText: label }).getByRole('definition');
const toNumber = (text) => Number(text.replace(/\D/g, ''));

/** Mở dashboard, đợi số thật thay khung chờ rồi đọc. */
async function readKpis(page) {
  await page.goto('/admin');
  await expect(kpi(page, 'Vé đã bán')).toHaveText(/\d/);
  return {
    tickets: toNumber(await kpi(page, 'Vé đã bán').textContent()),
    revenue: toNumber(await kpi(page, /^Doanh thu(?! combo)/).textContent()),
  };
}

test('vé vừa bán được cộng vào báo cáo của manager và admin', async ({
  page, browser, isMobile, loginAs, expectAccessible, showtime,
}) => {
  test.skip(isMobile, 'Trang quản trị dùng từ máy tính bảng trở lên');
  test.setTimeout(120_000);
  const seats = ['A1', 'A2'];
  const total = showtime.seatPrices.find(({ seatType }) => seatType === 'standard').amount * seats.length;
  let expected;

  await test.step('manager xem số liệu trước khi bán', async () => {
    await loginAs('managerA');
    const before = await readKpis(page);
    expected = { tickets: before.tickets + seats.length, revenue: before.revenue + total };
  });

  await test.step('khách vãng lai mua hai vé', async () => {
    const context = await browser.newContext();
    const guest = await context.newPage();
    await openSeatMap(guest, showtime.id);
    await holdSeats(guest, seats);
    await fillContact(guest, { fullName: 'Khách báo cáo', email: uniqueEmail() });
    await bookAndPay(guest, { total: formatVND(total), result: 'Mô phỏng thành công' });
    await expect(guest.getByRole('heading', { name: 'Đặt vé thành công' })).toBeVisible({ timeout: BACKGROUND_TIMEOUT });
    await context.close();
  });

  await test.step('manager thấy đúng số vé và doanh thu mới của rạp mình', async () => {
    expect(await readKpis(page)).toEqual(expected);
    await expect(page.getByRole('region', { name: 'Doanh thu theo ngày (VND)' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Rạp' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Doanh thu theo rạp' })).toHaveCount(0);
    await expectAccessible();
  });

  await test.step('admin thấy rạp đó trong bảng theo rạp và lọc ra cùng kết quả', async () => {
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
    await loginAs('admin');
    await page.goto('/admin');
    const row = page.getByRole('region', { name: 'Doanh thu theo rạp' })
      .getByRole('row').filter({ hasText: showtime.cinema.name });
    await expect(row).toContainText(formatVND(expected.revenue));
    await expectAccessible();

    await page.getByRole('combobox', { name: 'Rạp' }).selectOption({ label: showtime.cinema.name });
    await expect(page.getByRole('region', { name: 'Doanh thu theo rạp' })).toHaveCount(0);
    await expect.poll(async () => toNumber(await kpi(page, 'Vé đã bán').textContent())).toBe(expected.tickets);
  });
});
