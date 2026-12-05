# services/api – Service lõi

Chức năng: tài khoản & phân quyền (TV1), rạp/phim/suất chiếu (TV2), đặt vé (TV3), thống kê (TV4).

## Chạy local

Từ gốc repo, cấu hình `.env` rồi dùng `npm run dev:api`. Knex CLI cũng đọc `.env` ở gốc, giữ ưu tiên cho biến môi trường được truyền sẵn từ terminal/CI/Docker.

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run migrate -w services/api -- --env development
```

Khởi động PostgreSQL, chạy test, rồi áp dụng migration vào CSDL dev. Test mặc định chạy kiểm tra cấu hình và health. `test:db` cần PostgreSQL và `DATABASE_URL_TEST` trỏ tới `cinema_test`. [Hướng dẫn chạy TV2](../../docs/tv2/runbook.md)

## CSDL catalog

B1 tạo 11 bảng và 21 index. Mỗi connection có `statement_timeout` 5 giây. Môi trường test dùng URL riêng. [README migration](migrations/README.md)

Test DB chỉ tạo/xóa schema tạm tv2_b1_... trong cinema_test, không reset public hoặc database dev. Không tự chạy migrate:rollback trên dữ liệu dev để thử migration; bộ test lifecycle làm việc đó trong schema tạm.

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
