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

Đo coverage sau khi PostgreSQL sẵn sàng:

```powershell
npm.cmd run test:coverage -w services/api
```

Lượt đo chạy cả unit/HTTP và test DB trên schema tạm, tính toàn bộ file trong `services/api/src`. Xem bảng coverage trong terminal hoặc mở `services/api/coverage/index.html`. `test:coverage` cần `DATABASE_URL_TEST` và PostgreSQL; các lệnh test mặc định vẫn không cần DB.

## Seed và xác minh

Sau khi có B2, nạp seed vào catalog trống.

```powershell
npm.cmd run seed -w services/api -- --env development
docker compose exec db psql -U postgres -d cinema_core -c "SELECT 'cinemas' AS name, count(*) FROM cinemas UNION ALL SELECT 'movies', count(*) FROM movies UNION ALL SELECT 'showtimes', count(*) FROM showtimes;"
```

Kỳ vọng lần lượt 3 rạp, 30 phim và 500 suất. Chạy lại phải giữ nguyên số dòng và dữ liệu đã chỉnh. Seed bỏ qua catalog đã có dữ liệu. Khi khởi động cả hệ thống qua Compose, đặt `SEED_ON_START=false` nếu muốn bỏ qua seed.

B2 đã cung cấp `seed:reset` để nạp lại dữ liệu trước khi chạy Playwright. Lệnh chỉ dùng `cinema_test`.

## Kiểm tra API B3

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run openapi:check:b3 -w services/api
npm.cmd run dev:api
Invoke-RestMethod http://localhost:4000/cinemas
```

API public đọc rạp active đã seed. Test B3 dùng schema tạm riêng trong `cinema_test`, tự migrate và dọn sau khi chạy; không đổi dữ liệu dev. Test tích hợp gắn auth fixture để kiểm tra admin/manager. Server thật cần middleware A6 của TV1 và hiện trả 401 cho route quản trị nếu thiếu `req.auth` đã xác minh.

Khi đổi schema B3, chạy `npm.cmd run openapi:generate:b3 -w services/api` và kiểm tra diff `docs/tv2/openapi-b3.json`. CI kiểm tra đặc tả khớp schema. [README module](../../services/api/src/modules/cinemas/README.md)

## Kiểm tra API B4

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b4 -w services/api
```

B4 dùng bảng B1, không thêm migration hoặc reset dữ liệu dev. Test tạo schema tạm riêng trong `cinema_test`; có kiểm tra CRUD, FK, rollback, cạnh tranh khóa phim/combo và giữ snapshot giá suất. Auth fixture chỉ kiểm tra quyền B4, chưa kiểm chứng JWT của TV1.

Khi service đang chạy và catalog đã seed, đọc thử các endpoint public:

```powershell
Invoke-RestMethod http://localhost:4000/genres
Invoke-RestMethod 'http://localhost:4000/movies?q=phim&pageSize=8'
Invoke-RestMethod http://localhost:4000/combos
```

Route quản trị B4 chỉ nhận admin qua `req.auth` đã xác minh, hiện trả 401 khi chưa tích hợp A6. Public phim nhận `q`/`genreId`; filter theo rạp/ngày/định dạng/khung giờ thuộc B6 và hiện trả 400. Helper combo/tính tiền đã có nhưng caller booking và helper kiểm tra suất vẫn chờ TV3/B5.

Khi sửa schema B4, chạy `npm.cmd run openapi:generate:b4 -w services/api` và commit diff `docs/tv2/openapi-b4.json` cùng code. CI kiểm tra đồng bộ cả B3 và B4. [README catalog](../../services/api/src/modules/catalog/README.md)

## Kiểm tra API B5

B5 dùng schema B1, không có migration mới và không cần reset dữ liệu dev. Sau khi PostgreSQL và `DATABASE_URL_TEST` sẵn sàng:

```powershell
npm.cmd run openapi:generate:b5 -w services/api
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b5 -w services/api
```

Test B5 tạo schema tạm riêng trong `cinema_test`, kiểm tra CRUD draft, scope admin/manager, khoảng dọn phòng 15 phút, cạnh tranh lập lịch/mở bán, rollback snapshot, khóa phim/phòng/giá và helper booking lấy giờ sau khóa. Test mặc định kiểm tra schema, state machine, lifecycle job và JSON OpenAPI B5 khớp generator; `npm test` trong CI cũng chạy kiểm tra đặc tả này. Đây là hướng dẫn kiểm chứng, không khẳng định các lệnh đã chạy/pass trên workspace hiện tại.

Khi API đang chạy, dùng một ID suất đã mở bán trong dữ liệu hiện có:

```powershell
Invoke-RestMethod "http://localhost:4000/showtimes/<showtime-id>"
Invoke-RestMethod "http://localhost:4000/showtimes/<showtime-id>/seat-map"
```

Draft hoặc tài nguyên inactive nhận 404. Route quản trị vẫn cần middleware TV1 gắn `req.auth` đã xác minh; fixture test không chứng minh JWT thật đã tích hợp. Job chuyển trạng thái chạy khi khởi động và mỗi 30 giây, dừng trước khi pool DB đóng. Helper `getBookableShowtime` đã có phía TV2, caller/chữ ký cần TV3 review và tích hợp. Chưa có GET `/showtimes` hay bộ lọc B6. [README suất chiếu](../../services/api/src/modules/showtimes/README.md)
