# E2E (Playwright)

Chạy trên Docker Compose với CSDL `cinema_test`. Trước mỗi lần chạy, catalog được reset về dữ liệu mẫu.

```powershell
docker compose down -v
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build --wait
npm run test:e2e              # chạy tất cả (desktop + mobile)
npx playwright test --ui      # giao diện để debug
```

Cần file `.env` (copy từ `.env.example`) có `DATABASE_URL_TEST` trỏ tới `cinema_test`.

## Phân công file test (5 luồng nghiệp vụ mục 2.2)

| File | Luồng | Người viết |
| --- | --- | --- |
| `flow1-setup.spec.js` | Thiết lập hệ thống | TV2 |
| `email-verification.spec.js` | Đăng ký tài khoản | TV1 |
| `flow3-customer-booking.spec.js` | Khách hàng đặt vé | TV3 |
| `flow4-guest-booking.spec.js` | Khách vãng lai đặt vé | TV3 |
| `flow5-showtime-ops.spec.js` | Vận hành suất chiếu | TV4 |
| `dashboard.spec.js` | Báo cáo doanh thu (E4, E5) | TV4 |
| `users.spec.js` | Khóa, mở khóa tài khoản | TV4 |

## Luồng đặt vé (3 và 4)

`booking-helpers.js` có các bước dùng chung và fixture `showtime`: mỗi test nhận một suất chưa ai đặt trong `cinema_test`,
dùng xong thì nhả ghế và trả lại giờ chiếu. Muốn dùng fixture này thì import `test` từ `booking-helpers.js`.

- Email vé đọc qua API của Mailpit (`E2E_MAILPIT_URL`, mặc định `http://localhost:8025`).
- Token QR không có trong API nên được tính lại từ ID vé; `JWT_ACCESS_SECRET` phải trùng với service api.
- Mỗi lần chạy đủ hai project gửi khoảng 20 yêu cầu giữ ghế/đặt vé, giới hạn mặc định là 30 yêu cầu/15 phút mỗi IP.
  Chạy lại liên tục sẽ gặp lỗi 429: đợi hết 15 phút hoặc chỉ chạy test cần xem (`-g`).

## Vận hành suất chiếu (5)

`flow5-showtime-ops.spec.js` chỉ chạy trên desktop. Quản lý tạo suất vào một ngày ngẫu nhiên xa hơn lịch mẫu, mở bán,
khách vãng lai mua hai vé, nhân viên soát vé, rồi suất chuyển sang `started` và `completed`.
Test dùng `moveShowtime()` để dời giờ chiếu và đợi job của API (chạy mỗi 30 giây), nên mất khoảng một phút.

## Mẫu

```js
import { expect, test } from './fixtures.js';

test('admin xem danh sách rạp', async ({ page, loginAs }) => {
  await loginAs('admin');           // admin | managerA | managerB | staff | customer
  await page.goto('/admin/cinemas');
  await expect(page.getByRole('heading', { name: /rạp/i })).toBeVisible();
});
```

Ưu tiên tìm phần tử theo vai trò và nhãn (`getByRole`, `getByLabel`) thay vì class CSS: ổn định hơn và kiểm tra luôn trợ năng.