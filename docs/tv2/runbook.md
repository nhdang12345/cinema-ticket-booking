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

### Seed dữ liệu thử luồng đặt vé

Sau khi API đã migrate trên PostgreSQL local, chạy lệnh ở gốc repo. Phim, rạp, phòng và combo của bộ mẫu B2 còn được suất chiếu hoặc đơn đặt vé dùng tới sẽ bị ẩn, phần còn lại bị xóa. Đơn đặt vé cũ được giữ nguyên.

```powershell
npm.cmd run seed:booking -w services/api
```

Lệnh dùng `DATABASE_URL` trỏ tới `cinema_core` local. Thêm `-- --test` nếu muốn ghi vào `cinema_test` đã migrate qua `DATABASE_URL_TEST`. Seed thay bộ mẫu B2 bằng 10 phim có poster thật, hai cụm rạp giả lập cho mỗi tỉnh/thành, hai phòng mỗi cụm, ghế thường/VIP/đôi và ba combo. Ba tài khoản quản lý/nhân viên mẫu chuyển sang rạp mới cùng tỉnh/thành. Phim có ngày phát hành thật; ngày chiếu, địa chỉ, định dạng và giá là dữ liệu demo.

Lịch gồm các suất mở bán từ ngày mai tới hết bảy ngày theo giờ Việt Nam. Mỗi suất mới có giá chốt theo loại ghế. Chạy lại để bổ sung ngày mới và bỏ qua suất đã có hoặc trùng phòng. Chỉ các bản ghi mang ID của bộ B2 bị xóa hoặc ẩn.

Mở `http://localhost:8080/movies?q=Coco`, chọn phim rồi thử đặt vé. Nếu API chạy qua cổng mặc định, có thể kiểm tra danh sách suất trước bằng lệnh chỉ đọc:

```powershell
Invoke-RestMethod 'http://localhost:4000/api/showtimes?pageSize=1'
```

#### Nạp vào Render

Gói miễn phí của Render không cho mở shell nên lệnh chạy từ máy cá nhân, qua **External Database URL** (Render → `cinema-db` → Connect → External). URL chứa mật khẩu: không commit, không gửi vào nhóm.

```powershell
$url = Read-Host "External Database URL" -AsSecureString
$env:RENDER_DATABASE_URL = [System.Net.NetworkCredential]::new("", $url).Password
npm.cmd run seed:booking -w services/api -- --render
Remove-Item Env:RENDER_DATABASE_URL
```

Lệnh hiện tên CSDL và chờ gõ `yes`. Tất cả nằm trong một transaction: có lỗi thì không thay đổi gì. Lịch chỉ có bảy ngày nên chạy lại trước khi demo hoặc quay video. Nếu báo không xác minh được chứng chỉ TLS, kiểm tra lại URL và mạng đang dùng. Khi chắc chắn đúng URL mới thêm `--skip-cert-check` (kết nối vẫn mã hóa nhưng không xác minh máy chủ).

Dữ liệu tỉnh/thành theo [Quyết định 19/2025/QĐ-TTg](https://xaydungchinhsach.chinhphu.vn/bang-danh-muc-va-ma-so-cua-34-tinh-thanh-moi-cac-don-vi-hanh-chinh-cap-xa-moi-11925070418263625.htm). Poster liên kết tới nguồn của [Disney Movies](https://movies.disney.com/) và [20th Century Studios](https://www.20thcenturystudios.com/). Ảnh minh họa combo là [Microwave popcorn](https://commons.wikimedia.org/wiki/File:Microwave_popcorn-.jpg), CC0.

## Base URL và proxy frontend

Trong `.env` ở gốc repo, đặt biến frontend như sau; giữ nguyên các biến kết nối CSDL và cấu hình khác:

```dotenv
VITE_API_URL=/api
```

Vite đọc `.env` ở gốc repo, cần khởi động lại sau khi đổi biến. File `.env` không được commit; pull code không tự cập nhật file đã có. Chỉ đồng bộ prefix không cần migration hoặc reset dữ liệu.

Khi PostgreSQL đã sẵn sàng và API đã có dữ liệu cần kiểm tra, mở hai terminal tại gốc repo. Terminal thứ nhất chạy API:

```powershell
npm.cmd run dev:api
```

Terminal thứ hai chạy frontend:

```powershell
npm.cmd run dev:web
```

Trong terminal khác, kiểm tra trực tiếp service và qua proxy Vite (dùng cổng Vite in ra nếu khác 5173):

```powershell
Invoke-RestMethod http://localhost:4000/health
Invoke-RestMethod http://localhost:4000/health/ready
Invoke-RestMethod 'http://localhost:4000/api/movies?pageSize=1'
Invoke-RestMethod 'http://localhost:5173/api/movies?pageSize=1'
```

Health trả 200 khi service/DB tương ứng sẵn sàng. Hai URL phim trả 200 JSON với `{ data, pagination }`; danh sách có thể rỗng. Kiểm tra tương tự với `/api/cinemas`, `/api/genres`, `/api/combos`, `/api/showtimes?pageSize=1` trên cả hai cổng. Vite, nginx trong Docker và Vercel đều proxy `/api/*` sang service lõi, giữ nguyên prefix.

SPA tiếp tục gọi `api.get('/movies')` với base `/api`, không gọi `api.get('/api/movies')`. Trong Network của trình duyệt, request phải dùng origin web và path `/api/movies`, không có `/api/api` hoặc gọi thẳng cổng 4000. URL trực tiếp cũ `http://localhost:4000/movies` phải trả 404. GET `http://localhost:4000/api/admin/movies` không token trả 401. PowerShell báo lỗi HTTP với các trường hợp 404/401 dự kiến này.

Health check dùng `/health` và `/health/ready` trực tiếp trên service. Proxy SPA chuyển tiếp `/api/*`, gồm API nghiệp vụ và auth của TV1. Khôi phục phiên sau khi tải lại trang sử dụng refresh cookie hợp lệ qua `/api/auth/refresh`.

Fragment OpenAPI B3/B4/B5 trên develop còn `servers.url: "/"`; [PR D1 #29](https://github.com/nhdang12345/cinema-ticket-booking/pull/29) đang chuẩn bị base `/api` và Swagger UI. Các lệnh `openapi:check:*` chỉ xác minh snapshot khớp generator hiện tại, không tự chứng minh base đã khớp server. Dùng URL `/api/...` khi kiểm tra API đang chạy.

## Kiểm tra API B3

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run openapi:check:b3 -w services/api
Invoke-RestMethod http://localhost:4000/api/cinemas
```

Chạy API ở terminal riêng như hướng dẫn trên trước khi gọi HTTP. API public đọc rạp active đã seed. Test B3 dùng schema tạm riêng trong `cinema_test`, tự migrate và dọn sau khi chạy. Test module dùng fixture kiểm tra quyền admin/manager. Server xác thực bearer token bằng middleware TV1 trước khi vào router quản trị.

Khi đổi schema B3, chạy `npm.cmd run openapi:generate:b3 -w services/api` và kiểm tra diff `docs/tv2/openapi-b3.json`. CI kiểm tra đặc tả khớp schema. [README module](../../services/api/src/modules/cinemas/README.md)

## Kiểm tra API B4

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b4 -w services/api
```

B4 dùng bảng B1. Test tạo schema tạm riêng trong `cinema_test` để kiểm tra quyền qua fixture, CRUD, FK, rollback, cạnh tranh khóa phim/combo và snapshot giá suất.

Khi service đang chạy và catalog đã seed, đọc thử các endpoint public:

```powershell
Invoke-RestMethod http://localhost:4000/api/genres
Invoke-RestMethod 'http://localhost:4000/api/movies?q=phim&pageSize=8'
Invoke-RestMethod http://localhost:4000/api/combos
```

Route quản trị B4 chỉ nhận admin qua JWT đã xác minh. Danh sách phim public nhận `q`, `genreId` và filter lịch B6. Giữ ghế và đặt vé dùng helper kiểm tra suất B5. Đặt vé dùng thêm helper combo và tính tiền B4.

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
Invoke-RestMethod "http://localhost:4000/api/showtimes/<showtime-id>"
Invoke-RestMethod "http://localhost:4000/api/showtimes/<showtime-id>/seat-map"
```

Draft hoặc tài nguyên inactive nhận 404 khi gọi API public. Route quản trị xác thực JWT và kiểm tra phạm vi rạp. Job chuyển trạng thái chạy khi khởi động và mỗi 30 giây, dừng trước khi pool DB đóng. [README suất chiếu](../../services/api/src/modules/showtimes/README.md)

## Kiểm tra tìm kiếm B6

B6 dùng schema/index B1, không có migration/dependency mới và không reset dữ liệu dev. Từ gốc repo, sinh lại hai fragment hiện có trước khi kiểm tra:

```powershell
npm.cmd run openapi:generate:b4 -w services/api
npm.cmd run openapi:generate:b5 -w services/api
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run openapi:check:b4 -w services/api
npm.cmd run openapi:check:b5 -w services/api
npm.cmd run test:coverage -w services/api
```

Unit/HTTP B6 ở `test/search.test.js`, PostgreSQL ở `test/database/search.test.js`; DB test tự tạo/dọn schema tạm trong `cinema_test`. Có ca biên ngày/giờ Việt Nam, filter cùng suất, không trùng phim, phân trang/sort, query injection/lặp, scope manager và số query không tăng theo số dòng. Đây là hướng dẫn và phạm vi test đã viết, không khẳng định lệnh đã pass.

Khi API đang chạy và đã có dữ liệu, kiểm tra public (ngày ví dụ cần đổi thành ngày có suất tương lai):

```powershell
Invoke-RestMethod 'http://localhost:4000/api/movies?q=phim&pageSize=8'
Invoke-RestMethod 'http://localhost:4000/api/showtimes?pageSize=5&sort=startsAt:asc'
Invoke-RestMethod 'http://localhost:4000/api/movies?date=2026-12-20&format=2D&timeFrom=18:00&timeTo=22:00'
Invoke-RestMethod 'http://localhost:4000/api/showtimes?date=2026-12-20&format=2D&timeFrom=18:00&timeTo=22:00'
```

Kỳ vọng 200 với `{ data, pagination }`, có thể rỗng nếu không có suất phù hợp. `/showtimes?timeFrom=18:00` trả 400 vì thiếu date/timeTo; query lặp, sort lạ và ngày không hợp lệ cũng trả 400. Admin movies vẫn từ chối filter lịch, admin showtimes giữ scope và cần auth thật từ TV1.

B6 cập nhật `openapi-b4.json` và `openapi-b5.json`, không tạo fragment riêng. TV3 D1 nhận hai generator/fragment cập nhật để ghép Swagger; B8/B10 dùng query/envelope hiện có. Đo EXPLAIN/index chuyên sâu thuộc B7; E2E nghiệp vụ khi frontend sẵn sàng thuộc B11.

## Kiểm tra E2E luồng thiết lập

Chuẩn bị stack Docker Compose với API và `DATABASE_URL_TEST` cùng trỏ tới `cinema_test` theo [hướng dẫn E2E](../../e2e/README.md). Global setup reset dữ liệu mẫu trên CSDL kiểm thử. Nếu dùng cổng riêng, đặt `E2E_BASE_URL` và `E2E_API_URL` trước khi chạy.

```powershell
npm.cmd run test:e2e -- e2e/flow1-setup.spec.js --project=desktop --project=mobile
```

Luồng đăng nhập admin, tạo rạp, phòng và sơ đồ ghế, thêm thể loại, phim, giá và combo, rồi kiểm tra suất nháp sau khi tải lại. Xem [README quản trị catalog](../../apps/web/src/features/admin-catalog/README.md) để biết quyền và ràng buộc từng trang.

## Đo hiệu năng B7

Khi PostgreSQL sẵn sàng và `DATABASE_URL_TEST` trỏ `cinema_test`, chạy tuần tự từ gốc repo:

```powershell
npm.cmd run test:db -w services/api
npm.cmd run perf:catalog -w services/api -- --scale 1 --output coverage/b7/baseline-demo.json
npm.cmd run perf:catalog -w services/api -- --scale 100 --output coverage/b7/baseline-scale100.json
```

Không cần khởi động API/Vite, migrate hoặc reset dữ liệu dev. Công cụ tự dùng schema tạm riêng và server loopback, rồi dọn khi kết thúc. Không chạy cùng test/coverage hoặc tác vụ tải khác trên cùng DB. JSON nằm trong `services/api/coverage/b7/`, được Git bỏ qua; lưu kết quả cần giữ trước khi chạy coverage vì thư mục này có thể được tạo lại.

Report có SQL/bindings, plan EXPLAIN ANALYZE/BUFFERS, số query và thời gian HTTP. [Phương pháp, giới hạn và số đo trước/sau ngày 11/12/2026](performance.md). Kết quả local đã đạt mục tiêu danh sách dưới 200 ms ở hai quy mô; không tự khẳng định production hoặc tải đồng thời đạt hiệu năng tương tự. Khi so sánh thay đổi mới, giữ file baseline và dùng tên output riêng cho lượt sau.
