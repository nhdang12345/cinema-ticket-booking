import knex from 'knex';
import knexConfig from '../services/api/knexfile.js'; // tự nạp .env nếu có
import { createTicketToken } from '../services/api/src/modules/bookings/model.js';
import { expect, test as base } from './fixtures.js';

const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';
const STAFF_CINEMA_ID = '21000000-0000-4000-8000-000000000001'; // rạp của staff.a
// Webhook, email và hoàn tiền chạy nền
export const BACKGROUND_TIMEOUT = 30_000;

async function withDb(run) {
  const db = knex(knexConfig.test);
  try {
    return await run(db);
  } finally {
    await db.destroy();
  }
}

export const test = base.extend({
  /** Một suất chưa ai đặt ở rạp của staff, còn ít nhất một ngày mới chiếu. Dùng xong thì nhả ghế đang giữ. */
  showtime: async ({ request }, use) => {
    const row = await withDb((db) => db('showtimes AS s').join('rooms AS r', 'r.id', 's.room_id')
      .where({ 's.status': 'on_sale', 'r.cinema_id': STAFF_CINEMA_ID })
      .whereRaw("s.starts_at > now() + interval '1 day'")
      .whereNotExists(db('seat_holds AS h').whereRaw('h.showtime_id = s.id'))
      .orderBy(['s.starts_at', 's.id']).first('s.id', 's.starts_at', 's.ends_at'));
    if (!row) throw new Error('Không còn suất chiếu trống trong cinema_test');

    const response = await request.get(`/api/showtimes/${row.id}`);
    expect(response.ok()).toBe(true);
    await use((await response.json()).data);

    await withDb((db) => db.transaction(async (trx) => {
      const active = await trx('seat_holds').where({ showtime_id: row.id, status: 'active' }).pluck('id');
      await trx('seat_hold_seats').whereIn('hold_id', active).update({ is_active: false });
      await trx('seat_holds').whereIn('id', active).update({ status: 'released' });
      await trx('showtimes').where({ id: row.id }).update({ starts_at: row.starts_at, ends_at: row.ends_at });
    }));
  },
});

/** Dời giờ chiếu tới `minutes` phút tính từ bây giờ (số âm là đã qua), giữ nguyên thời lượng. */
export function moveShowtime(showtimeId, minutes) {
  return withDb((db) => db('showtimes').where({ id: showtimeId }).update({
    starts_at: db.raw("now() + (? * interval '1 minute')", [minutes]),
    ends_at: db.raw("now() + (? * interval '1 minute') + (ends_at - starts_at)", [minutes]),
  }));
}

/** Dời suất chiếu tới 30 phút nữa để vào giờ soát vé. */
export const startSoon = (showtimeId) => moveShowtime(showtimeId, 30);

/** API không trả token QR, nên tính lại từ ID vé như service api. Không in giá trị này ra. */
export async function ticketToken(bookingId, seatLabel) {
  const ticket = await withDb((db) => db('tickets AS t')
    .join('booking_seats AS bs', { 'bs.booking_id': 't.booking_id', 'bs.seat_id': 't.seat_id' })
    .where({ 't.booking_id': bookingId, 'bs.label': seatLabel }).first('t.id'));
  return createTicketToken(process.env.JWT_ACCESS_SECRET)(ticket.id);
}

export const uniqueEmail = () => `e2e-${crypto.randomUUID()}@example.test`;

/** Đợi email vé tới Mailpit rồi trả về nội dung. */
export async function waitForTicketEmail(request, email) {
  let id;
  await expect(async () => {
    const response = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:"${email}"` } });
    const { messages } = await response.json();
    expect(messages.length).toBe(1);
    id = messages[0].ID;
  }).toPass({ timeout: BACKGROUND_TIMEOUT });
  return (await request.get(`${MAILPIT_URL}/api/v1/message/${id}`)).json();
}

/** Mỗi ghế có đúng một ảnh QR riêng. So sánh bằng số lượng để mã đặt chỗ không lọt vào thông báo lỗi. */
export function expectQrPerSeat(mail, seatLabels) {
  const images = mail.Inline.filter((file) => file.ContentType === 'image/png');
  const used = new Set(images.map((file) => file.ContentID).filter((cid) => mail.HTML.includes(`cid:${cid}`)));
  expect(images.length, 'số ảnh QR đính kèm').toBe(seatLabels.length);
  expect(used.size, 'số ảnh QR hiển thị trong email').toBe(seatLabels.length);
  for (const label of seatLabels) {
    expect(mail.HTML.split(`alt="Mã QR ghế ${label}"`).length - 1, `số ảnh QR của ghế ${label}`).toBe(1);
  }
}

export const seat = (page, label) => page.getByRole('button', { name: new RegExp(`^Ghế ${label},`) });
export const step = (page, number) => page.getByRole('heading', { name: new RegExp(`^Bước ${number}/4`) });
export const holdButton = (page) => page.getByRole('button', { name: 'Giữ ghế và tiếp tục' });

export async function openSeatMap(page, showtimeId) {
  await page.goto(`/booking/${showtimeId}`);
  await expect(step(page, 1)).toBeVisible();
}

export async function selectSeats(page, labels) {
  for (const label of labels) {
    await seat(page, label).click();
    await expect(seat(page, label)).toHaveAttribute('aria-pressed', 'true');
  }
}

export async function holdSeats(page, labels) {
  await selectSeats(page, labels);
  await holdButton(page).click();
  await expect(step(page, 2)).toBeVisible();
}

export async function fillContact(page, { fullName, email }) {
  await page.getByLabel('Họ và tên').fill(fullName);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Xem lại đơn' }).click();
  await expect(step(page, 3)).toBeVisible();
}

/** Từ bước xem lại đơn: đặt vé, thanh toán giả lập rồi quay về trang kết quả. Trả về ID đơn. */
export async function bookAndPay(page, { total, result }) {
  await page.getByRole('button', { name: 'Đặt vé', exact: true }).click();
  await expect(step(page, 4)).toBeVisible();
  await expect(page.getByText(`Cần thanh toán: ${total}`)).toBeVisible();
  await page.getByRole('button', { name: 'Thanh toán', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Thanh toán giả lập' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: total })).toBeVisible();
  await page.getByRole('button', { name: result }).click();
  await page.waitForURL('**/booking/payment-result?bookingId=*');
  return new URL(page.url()).searchParams.get('bookingId');
}

/** Trang không được cuộn ngang ở cỡ điện thoại, máy tính bảng và máy tính. */
export async function expectNoHorizontalOverflow(page) {
  const original = page.viewportSize();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(
      () => page.locator('html').evaluate((root) => root.scrollWidth - root.clientWidth),
      { message: `phần tràn ngang ở ${width}px` },
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(original);
}
