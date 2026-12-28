import {
  BACKGROUND_TIMEOUT, bookAndPay, fillContact, holdSeats, moveShowtime, openSeatMap, startSoon, test, ticketToken,
  uniqueEmail,
} from './booking-helpers.js';
import { expect } from './fixtures.js';
import { formatVND } from '../apps/web/src/lib/format.js';

const DAY_MS = 86_400_000;
// Job chuyển trạng thái suất chiếu chạy mỗi 30 giây
const STATUS_TIMEOUT = 90_000;

/** Ngày ngẫu nhiên, xa hơn lịch mẫu: chạy lại sau khi lỗi không bị trùng lịch của lần trước. */
function randomFutureDate() {
  const days = 60 + Math.floor(Math.random() * 300);
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
}

test('quản lý mở bán suất chiếu, khách đặt vé, nhân viên soát vé rồi suất chiếu kết thúc', async ({
  page, browser, isMobile, loginAs, expectAccessible,
}) => {
  test.skip(isMobile, 'Trang quản trị dùng từ máy tính bảng trở lên');
  test.setTimeout(300_000);
  const seats = ['A1', 'A2'];
  const date = randomFutureDate();
  const dialog = page.getByRole('dialog');
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  let showtimeId;
  let bookingId;

  /** Mở form thêm suất chiếu và điền phim, phòng, định dạng đầu tiên cùng giờ chiếu. */
  async function fillShowtime() {
    await page.getByRole('button', { name: 'Thêm suất chiếu' }).click();
    for (const label of [/^Phim/, /^Phòng/, /^Định dạng/]) {
      await dialog.getByLabel(label).selectOption({ index: 1 });
    }
    await dialog.getByLabel(/^Bắt đầu/).fill(`${date}T10:00`);
  }

  try {
    await test.step('quản lý tạo suất chiếu nháp', async () => {
      await loginAs('managerA');
      await page.goto(`/admin/showtimes?date=${date}`);
      await fillShowtime();
      const created = page.waitForResponse((response) => response.request().method() === 'POST'
        && response.url().endsWith('/api/admin/showtimes'));
      await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
      const response = await created;
      expect(response.status()).toBe(201);
      showtimeId = (await response.json()).data.id;
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('row').filter({ hasText: 'Nháp' })).toHaveCount(1);
    });

    await test.step('không tạo được suất trùng phòng, trùng giờ', async () => {
      await fillShowtime();
      await dialog.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(dialog.getByRole('alert')).toContainText('Phòng đã có lịch chiếu trong khoảng giờ này');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    });

    await test.step('khách chưa thấy suất nháp', async () => {
      await guest.goto(`/booking/${showtimeId}`);
      await expect(guest.getByRole('heading', { name: 'Không tìm thấy suất chiếu' })).toBeVisible();
    });

    await test.step('quản lý mở bán', async () => {
      await page.getByRole('row').filter({ hasText: 'Nháp' }).getByRole('button', { name: 'Mở bán' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Mở bán' }).click();
      const row = page.getByRole('row').filter({ hasText: 'Đang bán' });
      await expect(row).toHaveCount(1);
      await expect(row.getByRole('button', { name: 'Mở bán' })).toHaveCount(0);
      await expect(page.getByText('Đã mở bán suất chiếu.')).toBeHidden({ timeout: 10_000 });
      await expectAccessible();
    });

    await test.step('khách vãng lai đặt hai vé', async () => {
      const { seatPrices } = (await (await guest.request.get(`/api/showtimes/${showtimeId}`)).json()).data;
      const total = seatPrices.find(({ seatType }) => seatType === 'standard').amount * seats.length;
      await openSeatMap(guest, showtimeId);
      await holdSeats(guest, seats);
      await fillContact(guest, { fullName: 'Khách luồng 5', email: uniqueEmail() });
      bookingId = await bookAndPay(guest, { total: formatVND(total), result: 'Mô phỏng thành công' });
      await expect(guest.getByRole('heading', { name: 'Đặt vé thành công' })).toBeVisible({ timeout: BACKGROUND_TIMEOUT });
    });

    await test.step('nhân viên soát vé khi tới giờ', async () => {
      await startSoon(showtimeId);
      await page.getByRole('button', { name: 'Đăng xuất' }).click();
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
      await loginAs('staff');
      await page.goto('/admin/check-in');
      await page.getByRole('combobox', { name: /^Suất chiếu/ }).selectOption(showtimeId);
      for (const label of seats) {
        await page.getByLabel('Mã QR trên vé').fill(await ticketToken(bookingId, label));
        await page.getByRole('button', { name: 'Soát vé', exact: true }).click();
        await expect(page.getByText(`Ghế ${label}`, { exact: true })).toBeVisible();
        await expect(page.getByRole('row').filter({ has: page.getByRole('cell', { name: label, exact: true }) }))
          .toContainText('Đã soát');
      }
    });

    await test.step('suất chiếu tự chuyển sang Đang chiếu rồi Đã kết thúc', async () => {
      const status = async () => {
        const response = await guest.request.get(`/api/showtimes/${showtimeId}`);
        return (await response.json()).data.status;
      };
      await moveShowtime(showtimeId, -1);
      await expect.poll(status, { timeout: STATUS_TIMEOUT, intervals: [2_000] }).toBe('started');
      await guest.goto(`/booking/${showtimeId}`);
      await expect(guest.getByRole('heading', { name: 'Suất chiếu không còn nhận đặt vé' })).toBeVisible();

      await moveShowtime(showtimeId, -DAY_MS / 60_000);
      await expect.poll(status, { timeout: STATUS_TIMEOUT, intervals: [2_000] }).toBe('completed');
    });
  } finally {
    await guestContext.close();
  }
});
