import { randomUUID } from 'node:crypto';
import { test, expect } from './fixtures.js';

const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const dayInMs = 24 * 60 * 60 * 1000;

function rowWithCell(page, name) {
  return page.getByRole('row').filter({ has: page.getByRole('cell', { name, exact: true }) });
}

async function openEditor(page, name) {
  await page.getByRole('button', { name, exact: true }).click();
  return page.getByRole('dialog', { name, exact: true });
}

async function saveEditor(dialog) {
  await dialog.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('flow 1 · admin thiết lập rạp, phim, giá và lập lịch suất chiếu', async ({ page, loginAs }) => {
  test.setTimeout(60_000);
  const suffix = randomUUID().slice(0, 8);
  const cinema = `00 Rạp E2E ${suffix}`;
  const room = `00 Phòng E2E ${suffix}`;
  const genre = `00 Thể loại E2E ${suffix}`;
  const movie = `Phim E2E ${suffix}`;
  const combo = `00 Combo E2E ${suffix}`;
  const now = Date.now();
  const releaseDate = vietnamDate.format(now - dayInMs);
  const screeningDate = vietnamDate.format(now + 2 * dayInMs);
  const showTime = '19:30';

  await test.step('Đăng nhập admin và tạo cụm rạp', async () => {
    await loginAs('admin');
    await page.goto('/admin/cinemas');
    const editor = await openEditor(page, 'Thêm cụm rạp');
    await editor.getByLabel('Tên cụm rạp').fill(cinema);
    await editor.getByLabel('Tỉnh / thành phố').fill('Hà Nội');
    await editor.getByLabel('Địa chỉ').fill('25 Tràng Tiền');
    await saveEditor(editor);
    await expect(rowWithCell(page, cinema).getByRole('cell', { name: 'Hà Nội', exact: true })).toBeVisible();
  });

  await test.step('Tạo phòng 2D và lưu sơ đồ ghế', async () => {
    await rowWithCell(page, cinema).getByRole('link', { name: 'Phòng chiếu', exact: true }).click();
    const editor = await openEditor(page, 'Thêm phòng');
    await editor.getByLabel('Tên phòng').fill(room);
    await editor.getByRole('checkbox', { name: '2D', exact: true }).check();
    await saveEditor(editor);

    const roomRow = rowWithCell(page, room);
    await expect(roomRow.getByRole('cell', { name: '2D', exact: true })).toBeVisible();
    const openSeatMap = roomRow.getByRole('button', { name: 'Sơ đồ ghế', exact: true });
    await openSeatMap.click();
    const map = page.getByRole('dialog', { name: `Sơ đồ ghế · ${room}`, exact: true });
    await map.getByLabel('Số hàng').fill('1');
    await map.getByLabel('Số cột').fill('2');
    await map.getByRole('button', { name: 'Tạo lưới ghế' }).click();
    await map.getByRole('button', { name: 'Ghế H1-2, hàng 1, cột 2, Thường' }).click();
    await map.getByLabel('Loại ghế').selectOption('vip');
    await saveEditor(map);

    await page.reload();
    await openSeatMap.click();
    await expect(map.getByRole('button', { name: 'Ghế H1-1, hàng 1, cột 1, Thường', exact: true })).toBeVisible();
    await expect(map.getByRole('button', { name: 'Ghế H1-2, hàng 1, cột 2, VIP', exact: true })).toBeVisible();
    await map.getByRole('button', { name: 'Đóng', exact: true }).click();
  });

  await test.step('Tạo thể loại và phim', async () => {
    await page.goto('/admin/movies?section=genres');
    const genreEditor = await openEditor(page, 'Thêm thể loại');
    await genreEditor.getByLabel('Tên thể loại').fill(genre);
    await saveEditor(genreEditor);
    await expect(rowWithCell(page, genre)).toBeVisible();

    await page.goto('/admin/movies');
    const movieEditor = await openEditor(page, 'Thêm phim');
    await movieEditor.getByLabel('Tên phim').fill(movie);
    await movieEditor.getByLabel('Nội dung').fill('Nội dung mẫu cho luồng thiết lập hệ thống.');
    await movieEditor.getByLabel('Thời lượng (phút)').fill('105');
    await movieEditor.getByLabel('Ngày khởi chiếu').fill(releaseDate);
    await movieEditor.getByLabel('Liên kết ảnh bìa').fill('https://example.com/poster.jpg');
    await movieEditor.getByRole('checkbox', { name: genre, exact: true }).check();
    await saveEditor(movieEditor);

    const search = page.getByRole('searchbox', { name: 'Tìm theo tên phim' });
    await search.fill(movie);
    await search.press('Enter');
    await expect(rowWithCell(page, movie).getByRole('cell', { name: genre, exact: true })).toBeVisible();
  });

  await test.step('Cấu hình giá vé ghế thường, VIP và combo', async () => {
    await page.goto('/admin/pricing');
    await page.getByLabel('Cụm rạp').selectOption({ label: cinema });
    for (const [seatType, amount] of [['Thường', '85000'], ['VIP', '110000']]) {
      const editor = await openEditor(page, 'Thêm giá vé');
      const cinemaOption = editor.getByRole('option', { name: cinema, exact: true });
      await expect(editor.getByLabel('Cụm rạp')).toHaveValue(await cinemaOption.getAttribute('value'));
      await editor.getByLabel('Định dạng').selectOption('2D');
      await editor.getByLabel('Loại ghế').selectOption({ label: seatType });
      await editor.getByLabel('Giá vé (VND)').fill(amount);
      await saveEditor(editor);

      const price = new Intl.NumberFormat('vi-VN').format(Number(amount));
      await expect(rowWithCell(page, seatType)).toContainText(price);
    }

    await page.goto('/admin/pricing?section=combos');
    const editor = await openEditor(page, 'Thêm combo');
    await editor.getByLabel('Tên combo').fill(combo);
    await editor.getByLabel('Mô tả').fill('Một phần bắp và một nước.');
    await editor.getByLabel('Liên kết ảnh').fill('https://example.com/combo.jpg');
    await editor.getByLabel('Giá (VND)').fill('75000');
    await saveEditor(editor);
    await expect(rowWithCell(page, combo)).toContainText('75.000');
  });

  await test.step('Lập lịch và kiểm tra suất chiếu nháp sau khi tải lại', async () => {
    await page.goto('/admin/showtimes');
    await page.getByLabel('Ngày chiếu').fill(screeningDate);
    await page.getByLabel('Cụm rạp').selectOption({ label: cinema });
    const editor = await openEditor(page, 'Thêm suất chiếu');
    await editor.getByLabel('Phim').selectOption({ label: movie });
    await editor.getByLabel('Phòng').selectOption({ label: room });
    await editor.getByLabel('Định dạng').selectOption('2D');
    await editor.getByLabel('Bắt đầu (giờ Việt Nam)').fill(`${screeningDate}T${showTime}`);
    await saveEditor(editor);

    await page.reload();
    const showtime = rowWithCell(page, movie);
    for (const name of [cinema, room, '2D', 'Nháp']) {
      await expect(showtime.getByRole('cell', { name, exact: true })).toBeVisible();
    }
    await expect(showtime).toContainText(screeningDate.split('-').reverse().join('/'));
    await expect(showtime).toContainText(showTime);
  });
});
