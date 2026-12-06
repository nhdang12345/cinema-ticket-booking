# services/api – Service lõi

Chức năng: tài khoản & phân quyền (TV1), rạp/phim/suất chiếu (TV2), đặt vé (TV3), thống kê (TV4).

## Chạy local

Từ gốc repo, cấu hình `.env` rồi dùng `npm run dev:api`. Knex CLI cũng đọc `.env` ở gốc, giữ ưu tiên cho biến môi trường được truyền sẵn từ terminal/CI/Docker.

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run migrate -w services/api -- --env development
npm.cmd run seed -w services/api -- --env development
```

Khởi động PostgreSQL, chạy test, áp dụng migration vào CSDL dev rồi nạp dữ liệu mẫu. Test mặc định kiểm tra cấu hình, dữ liệu demo và health. `test:db` cần PostgreSQL và `DATABASE_URL_TEST` trỏ tới `cinema_test`. [Hướng dẫn chạy TV2](../../docs/tv2/runbook.md)

## CSDL catalog

B1 tạo 11 bảng và 21 index. Mỗi connection có `statement_timeout` 5 giây. Môi trường test dùng URL riêng. [README migration](migrations/README.md)

B2 nạp dữ liệu demo gồm 3 rạp, 30 phim và 500 suất khi catalog trống. Chạy lại seed giữ nguyên dữ liệu đã có.

Test DB tạo schema tạm riêng trong `cinema_test`.

### Reset catalog trước khi chạy Playwright

Đặt `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test` dành riêng cho E2E. Chạy service API của bộ test với `NODE_ENV=test` để dùng cùng CSDL. Từ gốc repo, chạy trước khi bắt đầu suite.

```powershell
npm.cmd run migrate -w services/api -- --env test
npm.cmd run seed:reset -w services/api
```

Lệnh xóa catalog và các dòng ở bảng có khóa ngoại phụ thuộc, rồi nạp lại seed trong một transaction. Lệnh từ chối `NODE_ENV=production`. Mặc định seed lấy giờ PostgreSQL để có suất tương lai. Nếu suite cố định đồng hồ, truyền cùng mốc ISO 8601, ví dụ `npm.cmd run seed:reset -w services/api -- 2030-01-10T05:30:00Z`.

## Endpoint

| Method | Path | Mô tả |
| --- | --- | --- |
| GET | /health | Kiểm tra service còn sống |

Tài liệu đầy đủ: Swagger UI (sẽ có sau task D1).

## Cấu trúc thư mục gợi ý

```
src/
  modules/
    auth/        # TV1
    users/       # TV1
    cinemas/     # TV2
    movies/      # TV2
    showtimes/   # TV2
    bookings/    # TV3
    reports/     # TV4
  middlewares/
migrations/
seeds/
test/
```
