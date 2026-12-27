import { expect } from './fixtures.js';
import {
  BACKGROUND_TIMEOUT, bookAndPay, expectNoHorizontalOverflow, expectQrPerSeat, fillContact, holdButton, holdSeats,
  openSeatMap, seat, selectSeats, startSoon, step, test, ticketToken, uniqueEmail, waitForTicketEmail,
} from './booking-helpers.js';
import { formatVND } from '../apps/web/src/lib/format.js';

const standardTotal = (showtime, count) =>
  formatVND(showtime.seatPrices.find((price) => price.seatType === 'standard').amount * count);

test.describe('Khách vãng lai đặt vé', () => {
  test('đặt vé, tải lại giữa chừng, thanh toán, tra cứu rồi được soát vé một lần', async ({
    page, request, loginAs, expectAccessible, showtime,
  }) => {
    test.setTimeout(120_000);
    const seats = ['A1', 'A2'];
    const email = uniqueEmail();
    let bookingId;
    let mail;

    await test.step('chọn ghế', async () => {
      await openSeatMap(page, showtime.id);
      await selectSeats(page, seats);
      await expectAccessible();
      await expectNoHorizontalOverflow(page);
      await holdButton(page).click();
      await expect(step(page, 2)).toBeVisible();
    });

    await test.step('tải lại trang vẫn giữ ghế', async () => {
      await page.reload();
      await expect(step(page, 2)).toBeVisible();
      await expect(page.getByText(`Ghế đã giữ: ${seats.join(', ')}`)).toBeVisible();
      await expect(page.getByRole('timer')).not.toHaveText('00:00');
      await expectAccessible();
      await expectNoHorizontalOverflow(page);
    });

    await test.step('nhập thông tin và thanh toán', async () => {
      await fillContact(page, { fullName: 'Khách vãng lai E2E', email });
      await expectNoHorizontalOverflow(page);
      bookingId = await bookAndPay(page, { total: standardTotal(showtime, 2), result: 'Mô phỏng thành công' });
      await expect(page.getByRole('heading', { name: 'Đặt vé thành công' }))
        .toBeVisible({ timeout: BACKGROUND_TIMEOUT });
      await expectAccessible();
      await expectNoHorizontalOverflow(page);
    });

    await test.step('nhận email vé', async () => {
      mail = await waitForTicketEmail(request, email);
      expectQrPerSeat(mail, seats);
    });

    await test.step('tra cứu bằng mã trong email', async () => {
      const bookingCode = mail.Text.match(/Mã đặt chỗ: (\w{10})/)?.[1];
      expect(Boolean(bookingCode), 'email có mã đặt chỗ').toBe(true);
      await page.getByRole('main').getByRole('link', { name: 'Tra cứu vé' }).click();
      await page.getByLabel('Mã đặt chỗ').fill(bookingCode);
      await page.getByLabel('Email').fill(email);
      await page.getByRole('button', { name: 'Tra cứu', exact: true }).click();
      await expect(page.getByRole('definition').filter({ hasText: 'Đã xác nhận' })).toBeVisible();
      for (const label of seats) {
        await expect(page.getByRole('listitem').filter({ hasText: `Vé ghế ${label}` })).toContainText('Chưa soát');
      }
      await expect(page.getByText(email)).toHaveCount(0); // chỉ hiện email đã che
      expect(new URL(page.url()).search).toBe('');
      await expectAccessible();
    });

    await test.step('nhân viên soát vé, quét lại bị từ chối', async () => {
      await startSoon(showtime.id);
      const qrToken = await ticketToken(bookingId, 'A1');
      await loginAs('staff');
      await page.getByRole('link', { name: 'Soát vé', exact: true }).click();
      await page.getByRole('combobox', { name: /^Suất chiếu/ }).selectOption(showtime.id);

      const attendee = (label) => page.getByRole('row')
        .filter({ has: page.getByRole('cell', { name: label, exact: true }) });
      await expect(attendee('A1')).toContainText('Chưa soát');

      const scan = async () => {
        await page.getByLabel('Mã QR trên vé').fill(qrToken);
        await page.getByRole('button', { name: 'Soát vé', exact: true }).click();
      };
      await scan();
      await expect(page.getByText('Soát vé thành công')).toBeVisible();
      await expect(page.getByText('Ghế A1', { exact: true })).toBeVisible();
      await expect(attendee('A1')).toContainText('Đã soát');
      await expect(attendee('A2')).toContainText('Chưa soát');

      await scan();
      await expect(page.getByText('Vé đã được soát trước đó')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expect(page.getByText('Đăng nhập thành công')).toBeHidden(); // thông báo chung, không thuộc trang này
      await expectAccessible();
    });
  });

  test('thanh toán thất bại thì ghế được nhả', async ({ page, showtime }) => {
    test.setTimeout(60_000);
    await openSeatMap(page, showtime.id);
    await holdSeats(page, ['A1']);
    await fillContact(page, { fullName: 'Khách vãng lai E2E', email: uniqueEmail() });
    await bookAndPay(page, { total: standardTotal(showtime, 1), result: 'Mô phỏng thất bại' });
    await expect(page.getByRole('heading', { name: 'Thanh toán không thành công' }))
      .toBeVisible({ timeout: BACKGROUND_TIMEOUT });

    await page.getByRole('link', { name: 'Chọn lại ghế' }).click();
    await expect(step(page, 1)).toBeVisible();
    await expect(seat(page, 'A1')).toHaveAccessibleName(/còn trống$/);
  });

  test('hai khách giành một ghế: người đến sau được báo và chọn lại được', async ({ page, browser, showtime }) => {
    test.setTimeout(60_000);
    const otherContext = await browser.newContext();
    try {
      const pages = [page, await otherContext.newPage()];
      for (const visitor of pages) {
        await openSeatMap(visitor, showtime.id);
        await selectSeats(visitor, ['A1']);
      }
      await Promise.all(pages.map((visitor) => holdButton(visitor).click()));

      const outcomes = await Promise.all(pages.map(async (visitor) => {
        const taken = visitor.getByRole('alert').filter({ hasText: 'vừa có người giữ hoặc đặt' });
        await expect(step(visitor, 2).or(taken)).toBeVisible();
        return await taken.isVisible() ? 'lost' : 'won';
      }));
      expect([...outcomes].sort()).toEqual(['lost', 'won']);

      const loser = pages[outcomes.indexOf('lost')];
      await expect(step(loser, 1)).toBeVisible();
      await expect(seat(loser, 'A1')).toHaveAccessibleName(/đang được giữ$/);
      await holdSeats(loser, ['B1']);

      for (const visitor of pages) {
        await visitor.getByRole('button', { name: 'Chọn lại ghế' }).click();
        await expect(step(visitor, 1)).toBeVisible();
      }
      await expect(seat(loser, 'A1')).toHaveAccessibleName(/còn trống$/, { timeout: BACKGROUND_TIMEOUT });
    } finally {
      await otherContext.close();
    }
  });

  test('cảnh báo và từ chối khi để lại một ghế trống lẻ', async ({ page, showtime }) => {
    await openSeatMap(page, showtime.id);
    const warning = page.getByText('có thể để lại một ghế trống lẻ');
    await selectSeats(page, ['A2']);
    await expect(warning).toBeVisible();

    await holdButton(page).click();
    await expect(page.getByRole('alert')).toContainText('Lựa chọn này để lại một ghế trống lẻ');
    await expect(step(page, 1)).toBeVisible();

    await selectSeats(page, ['A1']);
    await expect(warning).toHaveCount(0);
  });
});
