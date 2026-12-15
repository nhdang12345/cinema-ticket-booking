# Hợp đồng API TV2

Hợp đồng TV2 cho B3–B6, gồm phần đã triển khai và phần đề xuất. TV1 cần xác nhận auth và phạm vi rạp; TV3 cần xác nhận envelope, OpenAPI và điểm tích hợp booking. Việc ghi trong tài liệu không tự đồng nghĩa đã được các thành viên liên quan xác nhận. [JSON mẫu](api-examples.json) · [Thiết kế CSDL](database.md)

B3 đã triển khai rạp, phòng và sơ đồ ghế tĩnh. B4 đã có thể loại, phim, bảng giá, combo và hai helper combo/tính tiền. B5 đã triển khai lập lịch, mở bán/chốt giá, job, chi tiết/sơ đồ theo suất và helper kiểm tra suất. [OpenAPI B3](openapi-b3.json), [B4](openapi-b4.json) và [B5](openapi-b5.json) sinh từ schema Zod. API quản trị cần middleware TV1 gắn `req.auth` đã xác minh; server hiện trả 401 khi chưa có tích hợp A6. B6 đã có danh sách suất public, lọc phim theo suất và filter lịch nâng cao trong nhánh. Việc triển khai không đồng nghĩa đã deploy hoặc đã được nhóm xác nhận.

## Phạm vi đã có và dự kiến

Trạng thái dưới đây áp dụng cho code B6. Xem [định nghĩa trạng thái](README.md#cách-đọc-và-trạng-thái) trước khi dùng tài liệu hoặc JSON mẫu để tích hợp.

| Phần | Trạng thái | Phụ trách |
| --- | --- | --- |
| GET `/cinemas`, `/cinemas/:id` | Đã triển khai | TV2 · B3 |
| CRUD `/admin/cinemas`, `/admin/rooms`; GET/PUT sơ đồ phòng | Đã triển khai; chờ tích hợp auth thật, hiện trả 401 khi thiếu `req.auth` | TV2 · B3 cung cấp; TV1 · A6 tích hợp |
| `/movies`, `/movies/:id`, `/genres`, `/combos` và CRUD phim/thể loại/giá/combo | Đã triển khai B4; public phim hỗ trợ q/genreId, quản trị chờ auth | TV2 · B4 |
| Filter `/movies` theo rạp/ngày/định dạng/khung giờ | Đã triển khai B6; mọi điều kiện khớp cùng một suất còn bán | TV2 · B6 |
| `/admin/showtimes`, chi tiết và chuyển trạng thái; `/showtimes/:id`, `/showtimes/:id/seat-map` | Đã triển khai router/service/job B5; quản trị chờ auth | TV2 · B5; sơ đồ tĩnh để TV3 ghép trạng thái ghế |
| GET `/showtimes` và các filter lịch nâng cao | Đã triển khai B6; lịch admin giữ scope quản trị | TV2 · B6 |
| `getActiveCombos`, `calculateSeatSubtotal` | Đã triển khai phía TV2; chưa có caller booking, chờ tích hợp | TV2 · B4 cung cấp; TV3 · D5/D6 dùng |
| `getBookableShowtime` | Đã có phía TV2 B5; chữ ký/caller chờ TV3 review và tích hợp | TV2 · B5 cung cấp; TV3 dùng trong booking |
| OpenAPI toàn hệ thống và Swagger UI | Chờ tích hợp; hiện có schema/generator B3/B4/B5 riêng | TV3 · D1, nhận schema/fragment từ TV2 |

Các route/filter B3–B6 dưới đây đã có code. Auth, helper booking và OpenAPI chung vẫn ghi rõ trạng thái chờ tích hợp trong phần Phối hợp.

## Quy ước

- Base API nghiệp vụ là `/api`. Các path trong bảng API dưới đây tương đối với base này: `/movies` tương ứng URL đầy đủ `/api/movies`, `/admin/movies` tương ứng `/api/admin/movies`.
- SPA dùng `VITE_API_URL=/api` trong `.env` ở gốc repo và tiếp tục gọi `api.get('/movies')`; không truyền thêm `/api` vào path của client. Gọi trực tiếp service dùng `http://localhost:4000/api/movies`. Vite, nginx trong Docker và Vercel proxy `/api/*` sang service lõi. [Hướng dẫn cấu hình](runbook.md#base-url-và-proxy-frontend)
- Health check dùng URL đầy đủ `/health`, `/health/ready` trên service, ngoài base `/api`; không gọi qua client nghiệp vụ có base `/api`.
- Fragment OpenAPI B3/B4/B5 hiện còn `servers.url: "/"`, chưa phản ánh base chạy thật. TV3 D1 đã chuẩn bị sửa thành `/api` cùng Swagger UI trong [PR #29](https://github.com/nhdang12345/cinema-ticket-booking/pull/29), đang chờ merge. Path OpenAPI như `/movies` vẫn giữ tương đối với `servers.url`.
- ID là chuỗi UUID, field JSON dùng camelCase. Thời điểm request có `Z` hoặc offset, response dùng UTC ISO 8601. Ngày và giờ lọc theo `Asia/Ho_Chi_Minh`.
- Format `2D/3D/IMAX`, loại ghế `standard/vip/double`, trạng thái suất `draft/on_sale/started/completed`. Đơn giá là số nguyên dương VND trong miền integer PostgreSQL.
- Chi tiết và ghi trả `{ data }`. Danh sách trả `{ data: [], pagination: { page, pageSize, total, totalPages } }`. Trang vượt cuối trả mảng rỗng. Khi không có kết quả, `totalPages = 0`.
- POST trả 201 với DTO chi tiết. PATCH và PUT trả 200 với DTO sau cập nhật. DELETE trả 204. Các response nghiệp vụ có `x-request-id`.
- Lỗi có dạng `{ error: { code, message } }`. 400 `VALIDATION_ERROR` cho dữ liệu sai hoặc field lạ. 401 cho thiếu/sai token, 403 `FORBIDDEN` cho sai vai trò, 404 `NOT_FOUND` cho tài nguyên thiếu hoặc ngoài phạm vi. Mã 409 theo nghiệp vụ gồm `SHOWTIME_OVERLAP`, `RESOURCE_IN_USE`, `INVALID_SHOWTIME_TRANSITION`, `PRICE_RULE_MISSING`, `SEAT_MAP_LOCKED`, `SEAT_MAP_EMPTY`, `SHOWTIME_NOT_BOOKABLE`, `DUPLICATE_RESOURCE`. 413/429 do middleware, 500/503 che lỗi nội bộ.

## Route public

Tất cả dùng GET. Phim, rạp và combo public dùng dữ liệu active. Suất danh sách là `on_sale` và chưa đến giờ bắt đầu. Chi tiết và sơ đồ cũng dùng được với suất `started/completed`. Cả hai yêu cầu rạp/phòng/phim còn active.

| Path | Field của tài nguyên |
| --- | --- |
| `/cinemas`, `/cinemas/:id` | `id, name, city, address` |
| `/genres` | `id, name` |
| `/movies` | `id, title, posterUrl, durationMinutes, releaseDate, genres` |
| `/movies/:id` | Phim danh sách + `synopsis, trailerUrl` |
| `/showtimes` | `id, movieId, roomId, cinemaId, format, startsAt, endsAt, status, movie, cinema, room` |
| `/showtimes/:id` | Suất danh sách + `seatPrices` |
| `/showtimes/:id/seat-map` | `roomId, seats` |
| `/combos` | `id, name, description, imageUrl, price` |

`genres[]` có `id, name`. Suất lồng `movie: { id, title, durationMinutes }` với thời lượng tính từ lịch, `cinema` theo DTO rạp và `room: { id, name }`. `seatPrices[]` có `seatType, amount`. `seats[]` có `id, roomId, label, rowIndex, columnIndex, seatType, capacity`. Mảng rỗng giữ dạng `[]`. `trailerUrl` có thể null.

## Route quản trị

Các collection có GET/POST và GET/PATCH/DELETE `/:id`. Dùng bearer token. Admin có đủ quyền. Manager chỉ CRUD suất của rạp mình và GET phòng thuộc rạp đó.

| Collection | Body POST bắt buộc |
| --- | --- |
| `/admin/cinemas` | `name, city, address` |
| `/admin/rooms` | `cinemaId, name, formats` |
| `/admin/genres` | `name` |
| `/admin/movies` | `title, synopsis, durationMinutes, releaseDate, posterUrl, genreIds` |
| `/admin/price-rules` | `cinemaId, format, seatType, amount` |
| `/admin/combos` | `name, description, imageUrl, price` |
| `/admin/showtimes` | `movieId, roomId, format, startsAt` |

DTO cinema/movie/combo dùng shape chi tiết public và thêm `isActive`. DTO room/price rule thêm `id, isActive` vào field tạo. Genre giữ `id, name`. Suất dùng DTO public tương ứng, gồm draft với `seatPrices: []` khi đọc chi tiết.

- `GET /admin/rooms/:id/seat-map` trả sơ đồ. `PUT` cùng path thay toàn bộ `{ seats: [{ label, rowIndex, columnIndex, seatType }] }` và trả sơ đồ mới. Admin thực hiện cả hai.
- Thay sơ đồ cấp ID ghế mới, chỉ cho phép khi chưa có suất hoặc mọi suất còn draft. Khi phòng từng mở bán (có suất `on_sale/started/completed`), trả 409 `SEAT_MAP_LOCKED` và giữ ID ghế. Mảng ghế rỗng hợp lệ.
- `PATCH /admin/showtimes/:id/status` nhận `{ status }`, trả chi tiết suất. Admin hoặc manager đúng rạp có thể kích hoạt đúng một bước `draft → on_sale → started → completed`. Mở bán phải còn trước `startsAt`; bắt đầu/kết thúc không trước giờ tương ứng. Gửi lại trạng thái hiện tại trả 200 và giữ snapshot.
- B5 khóa phòng cũ/mới theo ID tăng dần rồi khóa và đọc lại suất. Nếu phòng đã bị request khác thay đổi khi chờ khóa, trả 409 `RESOURCE_IN_USE` để caller đọc lại và thử lại. Mọi trạng thái đều chiếm phòng tới `endsAt + 15 phút`. Mở bán chốt giá theo các loại ghế thực có, cùng transaction đổi trạng thái; thiếu giá trả `PRICE_RULE_MISSING`, phòng trống trả `SEAT_MAP_EMPTY`. Lấy giờ sau khi chờ khóa phim/rạp/giá, không dùng thời điểm bắt đầu transaction.
- POST có `isActive: true` mặc định cho rạp/phòng/phim/giá/combo, và `trailerUrl: null` cho phim. PATCH yêu cầu ít nhất một field, giữ giá trị bị bỏ qua và thay toàn bộ `formats` hoặc `genreIds` nếu có gửi. Cấm đổi rạp của phòng. Server cấp ID và tính `endsAt`, `cinemaId` của suất, `capacity` của ghế.
- Trim chuỗi và yêu cầu giá trị khác rỗng. Giới hạn tên rạp/thành phố/combo 100, phòng/thể loại 80, phim 200, nhãn ghế 20, địa chỉ 300, synopsis 5.000, mô tả combo 1.000. URL HTTP/HTTPS tối đa 2.048 ký tự. `durationMinutes` nguyên dương trong miền integer PostgreSQL. `releaseDate` là ngày hợp lệ dạng `YYYY-MM-DD`, giữ nguyên ngày khi trả DTO. `genreIds` có 1–10 UUID duy nhất sau chuẩn hóa chữ thường; `formats` có 1–3 giá trị không trùng. Sơ đồ tối đa 500 đơn vị, hàng/cột 0–49. Khoảng trống không có record. Phòng trống chưa thể mở bán.
- Xóa suất chỉ khi draft. FK tới lịch, booking hoặc vé chặn xóa. Có thể gỡ liên kết thể loại của phim chưa có suất hoặc ghế con của phòng chưa có suất trong transaction. Tắt rạp/phòng/phim bị chặn khi còn suất `on_sale/started`. Chặn sửa thời lượng khi còn suất chưa hoàn thành. Giữ mọi cặp phòng–format còn được suất tham chiếu.
- B4 nhận ngày phát hành từ năm 0001 đến 9999, không nhận năm 0000 vì PostgreSQL không hỗ trợ. Khóa phim trước khi kiểm tra và ghi. Gửi lại thời lượng hiện tại là no-op hợp lệ; chỉ chặn thay đổi giá trị nếu còn suất chưa completed. PATCH thể loại thay toàn bộ liên kết trong transaction, kiểm tra đủ ID tồn tại trước khi xóa liên kết cũ. Xóa genre đang được dùng trả 409. Sửa/xóa rule giá không thay snapshot của suất đã bán.

## Filter và phân trang

`page` và `pageSize` mặc định 1 và 20. Cả hai là số nguyên dương, `pageSize` tối đa 100. Dùng `sort=<field>:<asc|desc>` theo bảng và thêm `id asc` để ổn định thứ tự. Query lặp hoặc ngoài schema trả 400. `isActive` nhận `true/false`.

| Path | Filter | Sort mặc định và các field khác |
| --- | --- | --- |
| `/cinemas` | `city` | `name:asc` |
| `/genres`, `/admin/genres` | — | `name:asc` |
| `/movies` | `q, genreId, cinemaId, date, format, timeFrom, timeTo` | `releaseDate:desc`, `title` |
| `/showtimes` | `movieId, cinemaId, date, format, timeFrom, timeTo` | `startsAt:asc` hoặc `startsAt:desc` |
| `/combos` | — | `name:asc`, `price` |
| `/admin/cinemas` | `city, isActive` | `name:asc` |
| `/admin/rooms` | `cinemaId, isActive` | `name:asc` |
| `/admin/movies` | `q, genreId, isActive` | `releaseDate:desc`, `title` |
| `/admin/showtimes` | `cinemaId, roomId, status, movieId, date, format, timeFrom, timeTo` | `startsAt:asc` hoặc `startsAt:desc` |
| `/admin/price-rules` | `cinemaId, format, seatType, isActive` | `amount:asc` |
| `/admin/combos` | `isActive` | `name:asc`, `price` |

`q` trim, tối đa 100 ký tự, tìm chuỗi con không phân biệt hoa thường và coi `%`, `_`, `\` là ký tự thường. Autocomplete dùng `/movies?q=...&pageSize=8`. B6: `date` lọc từ 00:00 địa phương đến trước 00:00 ngày kế tiếp; `timeFrom/timeTo` dùng `HH:mm`, gửi theo cặp cùng `date`, lấy đầu và bỏ cuối, với `timeFrom < timeTo`. Filter phim theo suất phải đồng thời khớp cùng một suất `on_sale` chưa tới giờ với phim/phòng/rạp active.

`date` là ngày hợp lệ `YYYY-MM-DD`, năm 0001–9999; HH:mm trong miền 00:00–23:59, không qua đêm. PostgreSQL chuyển biên theo `Asia/Ho_Chi_Minh`, không phụ thuộc timezone Node/DB. Ví dụ `date=2026-12-20` là `[2026-12-19T17:00:00Z, 2026-12-20T17:00:00Z)`; khung 18:00–22:00 cùng ngày là `[2026-12-20T11:00:00Z, 2026-12-20T15:00:00Z)`.

Không gửi filter suất thì `/movies` vẫn trả phim active chưa có lịch. Gửi bất kỳ filter lịch nào thì dùng EXISTS, không nhân bản phim hoặc tổng khi có nhiều suất phù hợp. `/showtimes` chỉ lấy suất `startsAt > giờ tham chiếu`, kể cả khi job B5 chưa kịp đổi trạng thái. Chi tiết public vẫn đọc started/completed. Count và rows dùng cùng mốc giờ trong request; dữ liệu vẫn có thể thay đổi giữa các truy vấn khi có cập nhật đồng thời.

Admin movies chỉ nhận `q/genreId/isActive` cùng phân trang/sort, không nhận filter lịch. Lịch admin không bị giới hạn on_sale/tương lai; manager chỉ xem rạp mình, chỉ định rạp/phòng ngoài scope trả 404. UUID hợp lệ không khớp collection public trả 200 với danh sách rỗng.

## Helper booking B4/B5

- Import `calculateSeatSubtotal` từ `services/api/src/modules/catalog/pricing.js`. Nhận `{ seatTypes, seatPrices }`, trong đó `seatTypes` có một phần tử cho mỗi đơn vị ghế và `seatPrices` là mảng `{ seatType, amount }` từ snapshot suất. Trả số nguyên VND, không truy vấn DB. Ghế đôi tính một lần theo đơn giá cả cặp; ghế rỗng trả 0. Input sai/giá trùng loại trả 400 `VALIDATION_ERROR`; thiếu giá cần dùng trả 409 `PRICE_RULE_MISSING`.
- Import `getActiveCombos` từ `services/api/src/modules/catalog/service.js`. Nhận `{ comboIds, trx }` với transaction Knex do TV3 mở. ID hợp lệ, duy nhất sau chuẩn hóa chữ thường; mảng rỗng trả `[]`. Khóa chia sẻ các combo theo ID tăng dần và giữ khóa đến khi caller kết thúc transaction. Trả DTO public theo thứ tự input; thiếu/inactive bất kỳ ID nào trả 404 thay vì trả một phần. TV3 kiểm tra số lượng và ghi snapshot đơn trong cùng transaction.
- Import `getBookableShowtime` từ `services/api/src/modules/showtimes/service.js`. Nhận `{ showtimeId, trx, now? }`, yêu cầu transaction Knex của caller. Khóa chia sẻ riêng hàng suất đến khi transaction kết thúc; kiểm tra tài nguyên active, status `on_sale`, chưa tới giờ chiếu và snapshot đủ giá cho các loại ghế thực có. Trả DTO chi tiết suất gồm `roomId/cinemaId/seatPrices`. Không tồn tại trả 404, không thể đặt trả 409 `SHOWTIME_NOT_BOOKABLE`, thiếu giá trả 409 `PRICE_RULE_MISSING`.
- Helper B5 dùng `clock_timestamp()` sau khi có khóa. `now` tùy chọn là callback `() => Date` cho test, được gọi sau khi khóa; không nhận một `Date` chụp sẵn. TV3 khóa suất trước hold/đơn, không lấy khóa phòng sau khóa suất và kiểm tra lại thời hạn sau các lần đợi khóa khác trước khi ghi quyết định.
- Ba helper đã có phía cung cấp; chữ ký/DTO và việc tích hợp của TV3 vẫn cần review/xác nhận. Không dùng giá catalog hiện tại thay giá đã chốt của suất/đơn. Job B5 chạy lúc khởi động và mỗi 30 giây, bỏ qua suất đang bị khóa rồi bắt kịp ở lượt sau; booking không được chỉ tin trạng thái job mà bỏ qua kiểm tra giờ.

## Phối hợp

| Điểm tích hợp | Người cung cấp | Người tích hợp/sử dụng | Trạng thái và điều kiện sẵn sàng |
| --- | --- | --- | --- |
| Auth và phạm vi rạp | TV1 · A6 cung cấp middleware và `req.auth` đã xác minh | TV2 gắn trước router; frontend gửi token qua API client | Chờ tích hợp. B3–B5 có fixture kiểm tra quyền/scope, chưa kiểm chứng JWT thật |
| Catalog và quan hệ auth/booking trong core | TV2 · B1 cung cấp bảng catalog | TV1 · A1 và TV3 · D5–D7 thêm bảng/FK thuộc phần mình | Catalog đã triển khai. Liên kết ngoài catalog còn là đề xuất; cần migration và test tích hợp tương ứng |
| Sơ đồ tĩnh và trạng thái ghế theo suất | TV2 cung cấp sơ đồ; TV3 cung cấp trạng thái giữ/đặt ghế | TV3 · D5/D8 ghép theo seat ID | B3 có sơ đồ phòng admin; B5 có sơ đồ public theo suất; ghép trạng thái chờ TV3 |
| Kiểm tra suất/combo và tính giá trong booking | TV2 · B4 cung cấp helper combo/tính tiền; B5 cung cấp kiểm tra suất | TV3 · D5/D6 truyền transaction, lưu snapshot giá | Ba helper đã có phía TV2. Caller và chữ ký liên module chờ TV3 tích hợp/xác nhận |
| OpenAPI chung | TV2 cung cấp Zod, `buildCinemaOpenApi()`, `buildCatalogOpenApi()` và `buildShowtimeOpenApi()` | TV3 · D1 ghép paths/tags, bearerAuth/ApiError và cung cấp Swagger UI | Đã có schema/generator B3/B4/B5; chờ tích hợp D1 |
| Frontend và báo cáo | TV2 cung cấp API catalog/suất; TV3 cung cấp snapshot đơn | TV2 · B8–B10 dùng khung TV4; TV4 · E4–E5 dùng snapshot báo cáo | Có API B3–B6; frontend B8–B10 chờ triển khai. Fragment B4/B5 cập nhật filter B6, chờ TV3 ghép D1. Báo cáo không dùng giá catalog hiện tại thay giá đã chốt của đơn |

- **TV1** cung cấp middleware xác thực và `req.auth = { userId, role, cinemaId }` dự kiến. Khi tích hợp, bảo vệ URL đầy đủ `/api/admin/*` trước các router nghiệp vụ đã mount tại `/api`. Xác thực và phân quyền trước truy vấn. Suy rạp từ phòng trong DB, kiểm tra cả phòng cũ/mới khi đổi lịch. Manager thấy 404 nếu truy cập tài nguyên ngoài rạp. Khôi phục phiên khi F5 còn cần AuthContext gọi refresh và cookie refresh token hợp lệ; cấu hình proxy không thay thế tích hợp auth.
- **TV3** sở hữu trạng thái ghế theo cặp suất–ghế. Ghép `seat-map` của TV2 với trạng thái TV3 bằng seat ID. Trong core, TV3 truyền transaction vào `getBookableShowtime({ showtimeId, trx, now })` (khóa chia sẻ suất), `getActiveCombos({ comboIds, trx })` và dùng hàm thuần `calculateSeatSubtotal({ seatTypes, seatPrices })`. Booking khóa suất trước dữ liệu giữ ghế và kiểm tra lại giờ. TV3 ghi snapshot giá của đơn. TV4 dùng snapshot khi báo cáo doanh thu.
- **Frontend** dùng `table.query` và đọc danh sách từ `data`, tổng từ `pagination.total`. Tách cache public/admin và sơ đồ tĩnh/trạng thái ghế. Khi mở bán, invalidate lịch công khai. Màn hình `/admin/cinemas` dùng API rạp/phòng, `/admin/pricing` dùng API giá/combo. SSR trang chia sẻ dùng chi tiết phim.
- **OpenAPI** dùng schema Zod và ví dụ của TV2 qua generator chung của TV3. Đổi DTO/route cập nhật hợp đồng, schema và nơi gọi cùng đợt.

Khi thay đổi một điểm tích hợp, cập nhật hợp đồng và trạng thái cùng code trong PR, mô tả ảnh hưởng tới bên sử dụng và ghi rõ phần còn chờ. Việc xác nhận của thành viên liên quan cần được thể hiện trong review/PR; không tự đổi một đề xuất thành “đã thống nhất”.
