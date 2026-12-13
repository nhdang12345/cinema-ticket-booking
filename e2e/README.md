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
| `flow2-register.spec.js` | Đăng ký tài khoản | TV1 |
| `flow3-customer-booking.spec.js` | Khách hàng đặt vé | TV3 |
| `flow4-guest-booking.spec.js` | Khách vãng lai đặt vé | TV3 |
| `flow5-showtime-ops.spec.js` | Vận hành suất chiếu | TV2 + TV3 |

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