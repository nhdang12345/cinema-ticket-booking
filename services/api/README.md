# services/api – Service lõi

Chức năng: tài khoản & phân quyền (TV1), rạp/phim/suất chiếu (TV2), đặt vé (TV3), thống kê (TV4).

## Chạy local

```bash
npm install
npm run dev        # đọc biến môi trường từ ../../.env
npm test
```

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
