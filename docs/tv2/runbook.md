# Chạy CSDL TV2

Chạy từ gốc repo bằng PowerShell với Node.js 22 LTS, từ 22.22.2. Mở Docker Desktop và tạo `.env` từ `.env.example` nếu chưa có. Hai URL phải khớp tài khoản và cổng PostgreSQL. `DATABASE_URL` dùng `cinema_core`, `DATABASE_URL_TEST` dùng `cinema_test` và không có query/fragment. Knex CLI đọc `.env` tại gốc repo.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd ci
docker compose up -d db
docker compose ps db
```

Chờ `db` báo `healthy`. Volume mới chạy `db/init.sql` để tạo các CSDL. Nếu volume cũ thiếu `cinema_test`, tạo riêng CSDL đó bằng lệnh sau. Đổi giá trị `-U` nếu đã đổi `POSTGRES_USER`.

```powershell
docker compose exec db psql -U postgres -d postgres -c "CREATE DATABASE cinema_test;"
```

## Kiểm tra và migrate

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run migrate -w services/api -- --env development
npm.cmd run migrate:status -w services/api -- --env development
```

Chỉ chạy migration dev sau khi test pass. Test DB dùng schema tạm trong `cinema_test` để kiểm tra khóa, index và rollback.

## Seed và xác minh

Sau khi có B2, nạp seed vào catalog trống.

```powershell
npm.cmd run seed -w services/api -- --env development
docker compose exec db psql -U postgres -d cinema_core -c "SELECT 'cinemas' AS name, count(*) FROM cinemas UNION ALL SELECT 'movies', count(*) FROM movies UNION ALL SELECT 'showtimes', count(*) FROM showtimes;"
```

Kỳ vọng lần lượt 3 rạp, 30 phim và 500 suất. Chạy lại phải giữ nguyên số dòng và dữ liệu đã chỉnh. Seed bỏ qua catalog đã có dữ liệu. Khi khởi động cả hệ thống qua Compose, đặt `SEED_ON_START=false` nếu muốn bỏ qua seed.

B2 sẽ cung cấp `seed:reset` để nạp lại dữ liệu trước khi chạy Playwright. Lệnh chỉ dùng `cinema_test`.
