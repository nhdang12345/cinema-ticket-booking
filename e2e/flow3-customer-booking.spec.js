import { DEMO_ACCOUNTS, expect } from './fixtures.js';
import {
  BACKGROUND_TIMEOUT, bookAndPay, expectNoHorizontalOverflow, expectQrPerSeat, fillContact, holdSeats,
  openSeatMap, seat, test, uniqueEmail, waitForTicketEmail,
} from './booking-helpers.js';
import { formatVND } from '../apps/web/src/lib/format.js';

test('khách hàng đặt vé kèm combo, nhận vé qua email, hủy và được hoàn tiền', async ({
  page, request, loginAs, expectAccessible, showtime,
}) => {
  test.setTimeout(120_000);
  const seats = ['A1', 'A2'];
  const email = uniqueEmail();
  const [combo] = (await (await request.get('/api/combos')).json()).data;
  const seatPrice = showtime.seatPrices.find((price) => price.seatType === 'standard').amount;
  const total = formatVND(seatPrice * seats.length + combo.price * 2);
  let bookingId;

  await loginAs('customer');

  await test.step('chọn ghế', async () => {
    await openSeatMap(page, showtime.id);
    await holdSeats(page, seats);
  });

  await test.step('thêm combo, thông tin tài khoản được điền sẵn', async () => {
    const add = page.getByRole('button', { name: `Thêm ${combo.name}`, exact: true });
    await add.click();
    await add.click();
    await expect(page.getByLabel('Họ và tên')).not.toHaveValue('');
    await expect(page.getByLabel('Email')).toHaveValue(DEMO_ACCOUNTS.customer.email);
    await fillContact(page, { fullName: 'Khách hàng E2E', email });
  });

  await test.step('kiểm tra tổng tiền', async () => {
    await expect(page.getByRole('listitem').filter({ hasText: `${combo.name} × 2` }))
      .toContainText(formatVND(combo.price * 2));
    await expect(page.getByRole('listitem').filter({ hasText: 'Tổng cộng' })).toContainText(total);
    await expectAccessible();
  });

  await test.step('thanh toán và nhận kết quả', async () => {
    bookingId = await bookAndPay(page, { total, result: 'Mô phỏng thành công' });
    await expect(page.getByRole('heading', { name: 'Đặt vé thành công' })).toBeVisible({ timeout: BACKGROUND_TIMEOUT });
    await expect(page.getByRole('definition').filter({ hasText: total })).toBeVisible();
    await expectAccessible();
  });

  await test.step('email vé có một mã QR cho mỗi ghế', async () => {
    expectQrPerSeat(await waitForTicketEmail(request, email), seats);
  });

  await test.step('ghế chuyển thành đã bán', async () => {
    await openSeatMap(page, showtime.id);
    for (const label of seats) await expect(seat(page, label)).toHaveAccessibleName(/đã bán$/);
  });

  await test.step('đơn nằm trong Vé của tôi', async () => {
    await page.getByRole('link', { name: 'Vé của tôi' }).click();
    const row = page.getByRole('row').filter({ has: page.locator(`a[href="/me/bookings/${bookingId}"]`) });
    await expect(row).toContainText(seats.join(', '));
    await expect(row).toContainText('Đã xác nhận');
    await expectAccessible();
    await expectNoHorizontalOverflow(page);
    await row.getByRole('link', { name: /^Xem chi tiết đơn/ }).click();
    await expect(page.getByRole('heading', { name: 'Chi tiết đơn đặt vé' })).toBeVisible();
  });

  await test.step('hủy đơn và được hoàn tiền', async () => {
    await page.getByRole('button', { name: 'Hủy đặt vé' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Xác nhận hủy' }).click();
    await expect(page.getByRole('definition').filter({ hasText: 'Đã hủy' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hủy đặt vé' })).toHaveCount(0);
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole('definition').filter({ hasText: 'Đã hoàn tiền' })).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: BACKGROUND_TIMEOUT });
    await expectAccessible();
  });

  await test.step('ghế trống trở lại', async () => {
    await openSeatMap(page, showtime.id);
    for (const label of seats) await expect(seat(page, label)).toHaveAccessibleName(/còn trống$/);
  });
});
