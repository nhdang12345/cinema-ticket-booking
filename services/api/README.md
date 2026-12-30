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

Khởi động PostgreSQL, chạy test, áp dụng migration vào CSDL dev rồi nạp dữ liệu mẫu. Test mặc định gồm unit và HTTP không cần CSDL. `test:db` cần PostgreSQL và `DATABASE_URL_TEST` trỏ tới `cinema_test`. [Hướng dẫn chạy TV2](../../docs/tv2/runbook.md)

`npm.cmd run test:coverage -w services/api` chạy cả test mặc định và test PostgreSQL, đo toàn bộ `src/**/*.js` và xuất báo cáo vào `services/api/coverage/`. Lệnh cần CSDL test giống `test:db`. Package coverage được khai báo ở gốc monorepo để Vitest đang được npm hoist tại root có thể nạp provider.

## CSDL catalog

B1 tạo 11 bảng và 21 index. Mỗi connection có `statement_timeout` 5 giây. Môi trường test dùng URL riêng. [README migration](migrations/README.md)

B2 nạp dữ liệu demo gồm 3 rạp, 30 phim và 500 suất khi catalog trống. Chạy lại seed giữ nguyên dữ liệu đã có.

`npm.cmd run seed:booking -w services/api` thay bộ mẫu B2 bằng catalog phim thật và lịch mở bán bảy ngày trên PostgreSQL local. [Lệnh chạy và dữ liệu mẫu](../../docs/tv2/runbook.md#seed-dữ-liệu-thử-luồng-đặt-vé)

Test DB tạo schema tạm riêng trong `cinema_test`.

B7 cung cấp `npm.cmd run perf:catalog -w services/api` để đo HTTP và EXPLAIN ANALYZE/BUFFERS trên fixture B2 trong schema tạm, kiểm tra số query theo pageSize và timeout PostgreSQL thật. Kết quả local giữ nguyên index B1, không có migration/API mới. [Số đo, giới hạn và cách chạy lại](../../docs/tv2/performance.md).

### Reset catalog trước khi chạy Playwright

Đặt `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test` dành riêng cho E2E. Chạy service API của bộ test với `NODE_ENV=test` để dùng cùng CSDL. Từ gốc repo, chạy trước khi bắt đầu suite.

```powershell
npm.cmd run migrate -w services/api -- --env test
npm.cmd run seed:reset -w services/api
```

Lệnh xóa catalog và các dòng ở bảng có khóa ngoại phụ thuộc, rồi nạp lại seed trong một transaction. Lệnh từ chối `NODE_ENV=production`. Mặc định seed lấy giờ PostgreSQL để có suất tương lai. Nếu suite cố định đồng hồ, truyền cùng mốc ISO 8601, ví dụ `npm.cmd run seed:reset -w services/api -- 2030-01-10T05:30:00Z`.

## Endpoint

Health check dùng URL đầy đủ `GET /health` để kiểm tra service còn sống và `GET /health/ready` để kiểm tra CSDL sẵn sàng; cả hai nằm ngoài prefix `/api`.

Các path nghiệp vụ trong bảng dưới đây tương đối với base `/api`. Ví dụ `/movies` là `http://localhost:4000/api/movies` khi gọi trực tiếp service. SPA dùng `VITE_API_URL=/api` trong `.env` ở gốc repo và tiếp tục gọi `api.get('/movies')`. Vite, nginx trong Docker và Vercel proxy `/api/*` sang service lõi. [Cấu hình và kiểm tra proxy](../../docs/tv2/runbook.md#base-url-và-proxy-frontend)

| Method | Path | Mô tả |
| --- | --- | --- |
| POST | /payments/webhook | Nhận sự kiện từ Payment, xác minh HMAC, lưu một lần theo `eventId` |
| GET | /cinemas, /cinemas/:id | Danh sách/chi tiết rạp active |
| GET/POST | /admin/cinemas | Danh sách/tạo rạp (admin) |
| GET/PATCH/DELETE | /admin/cinemas/:id | Chi tiết/sửa/xóa rạp (admin) |
| GET/POST | /admin/rooms | Đọc phòng (admin/manager đúng rạp), tạo phòng (admin) |
| GET/PATCH/DELETE | /admin/rooms/:id | Đọc phòng (admin/manager đúng rạp), sửa/xóa (admin) |
| GET/PUT | /admin/rooms/:id/seat-map | Đọc/thay sơ đồ ghế (admin) |
| GET | /genres, /movies, /movies/:id, /combos | Thể loại, phim/combo active; phim hỗ trợ q/genreId và filter lịch B6 |
| GET/POST | /admin/genres, /admin/movies, /admin/price-rules, /admin/combos | Danh sách/tạo catalog (admin) |
| GET/PATCH/DELETE | Các collection catalog quản trị + /:id | Chi tiết/sửa/xóa catalog (admin) |
| GET/POST | /admin/showtimes | Danh sách/tạo lịch draft (admin/manager đúng rạp) |
| GET/PATCH/DELETE | /admin/showtimes/:id | Chi tiết/sửa/xóa theo scope; chỉ sửa/xóa draft |
| PATCH | /admin/showtimes/:id/status | Mở bán/chuyển trạng thái đúng giờ, giữ snapshot giá |
| GET | /showtimes | Danh sách suất on_sale tương lai; filter phim/rạp/ngày/định dạng/khung giờ B6 |
| GET | /showtimes/:id, /showtimes/:id/seat-map | Chi tiết suất công khai và sơ đồ tĩnh |
| GET | /admin/reports/summary, /revenue-by-day, /top-movies, /by-cinema | Báo cáo doanh thu, số vé, tỉ lệ lấp đầy (admin/manager đúng rạp) · [cách tính](src/modules/reports/README.md) |

B3–B6 dùng chung Swagger UI tại [localhost:4000/api/docs/](http://localhost:4000/api/docs/) và OpenAPI 3.1 tại [localhost:4000/api/openapi.json](http://localhost:4000/api/openapi.json). Khi truy cập qua SPA, dùng `/api/docs/` trên cùng origin. Swagger thêm prefix `/api` thông qua trường `servers` trong đặc tả.

Chạy `npm run openapi:generate -w services/api` để xuất `services/api/openapi.generated.json` từ schema Zod hiện tại. Chạy `npm run openapi:lint` ở gốc repo để sinh lại và lint bằng Redocly như CI. Khi sửa API, cập nhật fragment OpenAPI của module và sinh lại snapshot TV2 tương ứng bằng các lệnh bên dưới.

B3: [README module](src/modules/cinemas/README.md) · [OpenAPI](../../docs/tv2/openapi-b3.json). API quản trị chờ middleware A6 của TV1 gắn `req.auth` đã xác minh; server từ chối bằng 401 khi thiếu xác thực. Test chỉ dùng auth fixture trong bộ test. Sinh/kiểm tra đặc tả bằng `npm.cmd run openapi:generate:b3 -w services/api` và `npm.cmd run openapi:check:b3 -w services/api`.

B4: [README catalog](src/modules/catalog/README.md) · [OpenAPI](../../docs/tv2/openapi-b4.json). CRUD phim/thể loại/giá/combo và hai helper `calculateSeatSubtotal`/`getActiveCombos` đã có phía TV2; caller booking chờ TV3. Không có migration mới. B6 đã có filter phim theo cùng một suất còn bán. Sinh/kiểm tra đặc tả bằng `npm.cmd run openapi:generate:b4 -w services/api` và `npm.cmd run openapi:check:b4 -w services/api`.

B5: [README suất chiếu](src/modules/showtimes/README.md) · [OpenAPI](../../docs/tv2/openapi-b5.json). Đã triển khai lập lịch, chống trùng với 15 phút dọn phòng, mở bán/chốt giá, chuyển trạng thái và helper `getBookableShowtime`. Job chạy khi khởi động và mỗi 30 giây, được dừng trước khi đóng DB. Auth thật/caller booking còn chờ TV1/TV3. Không thêm migration hoặc dependency. B6 đã bổ sung `GET /showtimes` và filter lịch nâng cao; ngày/giờ theo `Asia/Ho_Chi_Minh`, giữ scope quản trị. Sinh/kiểm tra đặc tả bằng `npm.cmd run openapi:generate:b5 -w services/api` và `npm.cmd run openapi:check:b5 -w services/api`; test mặc định cũng kiểm tra JSON B5 khớp generator.

## Cấu trúc thư mục gợi ý

```
src/
  modules/
    auth/        # TV1
    users/       # TV1
    cinemas/     # TV2
    catalog/     # TV2: phim, thể loại, bảng giá, combo và helper tính tiền
    showtimes/   # TV2
    bookings/    # TV3
    reports/     # TV4
  middlewares/
migrations/
seeds/
test/
```
