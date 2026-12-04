# Hợp đồng tích hợp backend TV2

Hợp đồng này đề xuất các điểm cố định giữa TV2 với frontend, auth, booking và thống kê. Người dùng xác nhận ngày 03/12/2026 rằng chưa có hợp đồng khác từ các thành viên; bản này dùng để trao đổi với nhóm. TV3 tích hợp vào hợp đồng API toàn hệ thống của C3/D1. Các endpoint dưới đây là kế hoạch triển khai, chưa phải API đang hoạt động trong repo.

Mô hình dữ liệu xem [ERD](tv2-data-design.md). Các request/response mẫu để frontend dựng dữ liệu giả nằm trong [tv2-api-examples.json](examples/tv2-api-examples.json); lấy từng object theo bảng bên dưới, không trả cả file như một response HTTP. Ngày giờ và URL ảnh trong ví dụ chỉ là dữ liệu minh họa.

| Object trong file mẫu | Endpoint/status minh họa |
| --- | --- |
| `cinemaList`, `cinemaDetail` | GET `/cinemas`, GET `/cinemas/:id`, HTTP 200 |
| `genreList` | GET `/genres`, HTTP 200 |
| `movieList` | GET `/movies`, HTTP 200 |
| `movieDetail` | GET `/movies/:id`, HTTP 200 |
| `showtimeList` | GET `/showtimes`, HTTP 200 |
| `showtimeDetail` | GET `/showtimes/:id`, HTTP 200 |
| `seatMap` | GET `/showtimes/:id/seat-map`, HTTP 200 |
| `comboList` | GET `/combos`, HTTP 200 |
| `showtimeCreateRequest`, `showtimeCreated` | Body POST `/admin/showtimes` và response HTTP 201 |
| `showtimePublishRequest` | Body PATCH `/admin/showtimes/:id/status`; response HTTP 200 theo `showtimeDetail` |
| `validationError` | Request không hợp lệ, HTTP 400 |

**Đã xác nhận với người dùng ngày 03/12/2026:** làm backend trước, frontend B8–B10 làm sau; khóa sơ đồ sau khi phòng từng mở bán; tự chuyển trạng thái suất bằng job 30 giây; giá cố định theo rạp/format/loại ghế, double tính cả cặp và chốt khi mở bán; dọn phòng 15 phút. Mô hình TV2 đã chốt trong [thiết kế logic v1](tv2-database-logical.md); quy ước giao tiếp chung vẫn cần trao đổi với nhóm.

Luồng kết nối: **lấy rạp/thể loại → tìm phim → đọc chi tiết phim và danh sách suất → đọc suất/sơ đồ ghế → sang API giữ ghế/booking TV3**. Luồng admin: **tạo draft → kiểm tra dữ liệu → mở bán**. Các số tiền trong mẫu chỉ là dữ liệu minh họa, không phải mức giá kinh doanh bắt buộc.

## Quy ước HTTP và dữ liệu

| Nội dung | Quy ước đề xuất |
| --- | --- |
| Base URL | `VITE_API_URL`, ví dụ `http://localhost:4000`; route nghiệp vụ bắt đầu trực tiếp bằng `/movies`, `/cinemas`… theo khung hiện tại |
| Prefix | Chưa thêm `/api/v1`; route TV2 có `/admin` khi phục vụ quản trị. Không đổi route auth/webhook của thành viên khác |
| Định dạng | JSON, tên field `camelCase`; bảng/cột PostgreSQL `snake_case` |
| ID | UUID dạng string cho entity TV2; không dùng số thứ tự hoặc tên phim làm khóa liên kết |
| Thời gian | Input timestamp có `Z` hoặc offset rõ ràng; lưu `timestamptz`, response chuẩn UTC ISO 8601. Ngày `YYYY-MM-DD` và khung giờ lọc hiểu theo `Asia/Ho_Chi_Minh` |
| Tiền | Đơn giá nguyên từ 1 đến 2.147.483.647 VND, không chứa dấu phân cách hay ký hiệu tiền; không tính bằng số thực |
| Enum | Format `2D`, `3D`, `IMAX`; loại ghế `standard`, `vip`, `double`; trạng thái suất `draft`, `on_sale`, `started`, `completed` |
| Trạng thái hoạt động | `isActive` cho rạp, phòng, phim, giá và combo. Ngừng sử dụng không xóa lịch sử |
| Null và field thiếu | `null` chỉ cho field schema cho phép. Trong PATCH, thiếu field nghĩa là giữ nguyên; gửi `null` là yêu cầu xóa giá trị |
| Validation | Không nhận field ngoài schema trong body; query không được hỗ trợ trả 400. PATCH rỗng trả 400 |
| Auth | `Authorization: Bearer <accessToken>` cho admin/manager; đọc public không cần token |
| Trace | Response có `x-request-id` từ middleware chung |

Thành công một tài nguyên hoặc tạo mới: `{ "data": { ... } }`. Danh sách: `{ "data": [...], "pagination": { "page": 1, "pageSize": 20, "total": 45, "totalPages": 3 } }`. Danh sách rỗng trả `data: []`, `total: 0`, `totalPages: 0`; trang vượt cuối trả danh sách rỗng. DELETE thành công trả 204 và không có body.

Lỗi giữ đúng format trong CONTRIBUTING: `{ "error": { "code": "VALIDATION_ERROR", "message": "Dữ liệu không hợp lệ" } }`. Không thêm cấu trúc `errors/details` riêng cho TV2. Frontend có thể validation tại field bằng schema dùng chung, và hiển thị lỗi server tại biểu mẫu; nếu nhóm cần lỗi field từ server, TV1/TV3 phải sửa hợp đồng chung trước.

| HTTP status | Khi dùng | Code điển hình |
| --- | --- | --- |
| 200 / 201 / 204 | Đọc/sửa/chuyển trạng thái; tạo; xóa | Không có `error` |
| 400 | Body/query/ID sai schema, thiếu offset giờ, sort không cho phép | `VALIDATION_ERROR` |
| 401 | Chưa xác thực hoặc token không hợp lệ | Theo middleware TV1 |
| 403 | Vai trò không được dùng chức năng | `FORBIDDEN` |
| 404 | Không tồn tại, public truy cập draft/inactive, tài nguyên ngoài rạp của manager | `NOT_FOUND` |
| 409 | Trùng lịch/khóa nghiệp vụ, tài nguyên đang dùng, đổi trạng thái sai | `SHOWTIME_OVERLAP`, `RESOURCE_IN_USE`, `INVALID_SHOWTIME_TRANSITION`, `PRICE_RULE_MISSING`, `SEAT_MAP_LOCKED`, `DUPLICATE_RESOURCE` |
| 413 / 429 | Body quá lớn, rate limit | Theo middleware chung |
| 500 / 503 | Lỗi nội bộ; CSDL timeout/tạm không sẵn sàng | `INTERNAL_ERROR` / `SERVICE_UNAVAILABLE`, không lộ SQL hoặc stack |

### Phân trang và tìm kiếm

Danh sách dùng `page=1`, `pageSize=20`. Cả hai là số nguyên dương; `pageSize` tối đa 100, vượt giới hạn trả 400 thay vì tự cắt. Đồng bộ với `useTableParams` hiện có: dùng **`sort=<field>:<asc|desc>`**, ví dụ `sort=releaseDate:desc`. Khi không gửi sort, dùng mặc định theo bảng; field ngoài whitelist, thiếu chiều hoặc định dạng sai trả 400. Luôn thêm `id asc` làm khóa phụ. Query `isActive` chỉ nhận chuỗi `true` hoặc `false`; query dạng mảng/lặp tham số trả 400. Các API danh sách đều có phân trang; sơ đồ ghế là một document có giới hạn tối đa 500 đơn vị ghế/phòng, không chia trang.

URL màn hình có thể dùng `sort=releaseDate&dir=desc`; hook chuyển thành query API `sort=releaseDate:desc`. Gửi `table.query` qua API client, không chuyển nguyên URL màn hình thành query backend. API chỉ nhận sort kết hợp như trên; vẫn phải kiểm tra số nguyên dương và whitelist ở server dù frontend có xử lý URL.

`q` được trim, dài tối đa 100 ký tự; chuỗi rỗng coi như không lọc. Tìm chuỗi con không phân biệt hoa thường; `%` và `_` trong input được hiểu như ký tự người dùng tìm, không biến thành wildcard tùy ý. Autocomplete dùng `GET /movies?q=...&page=1&pageSize=8`; frontend debounce khoảng 300 ms và bỏ kết quả request cũ.

| Endpoint danh sách | Filter cho phép | Sort mặc định và whitelist |
| --- | --- | --- |
| `/movies` | `q`, `genreId`, `cinemaId`, `date`, `format`, `timeFrom`, `timeTo` | `releaseDate desc`; `releaseDate`, `title` |
| `/cinemas` | `city` | `name asc`; `name` |
| `/genres` | Không có filter nghiệp vụ | `name asc`; `name` |
| `/showtimes` | `movieId`, `cinemaId`, `date`, `format`, `timeFrom`, `timeTo` | `startsAt asc`; `startsAt` |
| `/combos` | Không có filter nghiệp vụ | `name asc`; `name`, `price` |
| `/admin/cinemas` | `city`, `isActive` | `name asc`; `name` |
| `/admin/rooms` | `cinemaId`, `isActive` | `name asc`; `name` |
| `/admin/movies` | `q`, `genreId`, `isActive` | `releaseDate desc`; `releaseDate`, `title` |
| `/admin/genres` | Không có filter nghiệp vụ | `name asc`; `name` |
| `/admin/price-rules` | `cinemaId`, `format`, `seatType`, `isActive` | `amount asc`; `amount` |
| `/admin/combos` | `isActive` | `name asc`; `name`, `price` |
| `/admin/showtimes` | `movieId`, `cinemaId`, `roomId`, `date`, `format`, `status`, `timeFrom`, `timeTo` | `startsAt asc`; `startsAt` |

`date` chọn các suất bắt đầu trong ngày địa phương: từ 00:00 của ngày đó đến trước 00:00 ngày kế tiếp. Ví dụ `2026-12-20` tương ứng `[2026-12-19T17:00:00Z, 2026-12-20T17:00:00Z)`. Khung giờ là `HH:mm`, lấy đầu và không lấy cuối; phải có cả `timeFrom` lẫn `timeTo` và có `date`, với `timeFrom < timeTo`; chưa hỗ trợ khung qua nửa đêm. Filter phim theo rạp/ngày/giờ/format phải cùng khớp **một suất chiếu**, dùng điều kiện tồn tại để tránh trùng phim do JOIN.

Public `/showtimes` chỉ liệt kê suất `on_sale`, còn trong thời gian bán và có rạp/phòng/phim hoạt động. `/movies` mặc định liệt kê phim hoạt động, kể cả phim chưa có suất; khi có filter suất thì áp dụng điều kiện trên. Không thêm tab/enum trạng thái phim nếu frontend chưa cần.

## Danh sách endpoint

### API public

| Method | Route | Mục đích và dữ liệu chính |
| --- | --- | --- |
| GET | `/cinemas` | Danh sách rạp hoạt động và địa chỉ/thành phố |
| GET | `/cinemas/:id` | Chi tiết rạp; frontend dùng `/showtimes?cinemaId=...` cho lịch |
| GET | `/genres` | Thể loại để dựng bộ lọc |
| GET | `/movies` | Tìm/lọc phim và autocomplete; không trả toàn bộ lịch trong từng phim |
| GET | `/movies/:id` | Chi tiết phim và thể loại; lấy suất qua `/showtimes?movieId=...` |
| GET | `/showtimes` | Lịch chiếu có tóm tắt phim, rạp, phòng để tránh frontend gọi N+1 |
| GET | `/showtimes/:id` | Chi tiết suất, trạng thái và `seatPrices` đã chốt; draft trả 404 |
| GET | `/showtimes/:id/seat-map` | Sơ đồ ghế tĩnh: ID, nhãn, vị trí, loại, sức chứa; không trả trạng thái giữ/bán |
| GET | `/combos` | Combo hoạt động và giá hiện tại |

Chi tiết suất và sơ đồ được công khai cho `on_sale`, `started`, `completed` khi các tài nguyên liên quan còn hoạt động; suất hết giờ không thể tiếp tục bán chỉ vì endpoint chi tiết vẫn trả 200. Booking/vé lấy thông tin lịch sử từ snapshot của TV3 nếu catalog đã ngừng sử dụng.

### Field response để frontend kết nối

Các field trong bảng là bắt buộc; chỉ `trailerUrl` có thể null. Danh sách dùng envelope `data: [...]` và `pagination`; chi tiết dùng `data: {...}`. Mảng thể loại, giá và ghế luôn là mảng, không đổi thành null khi rỗng.

| Route | Field trong mỗi tài nguyên |
| --- | --- |
| `/cinemas`, `/cinemas/:id` | `id`, `name`, `city`, `address` |
| `/genres` | `id`, `name` |
| `/movies` | `id`, `title`, `posterUrl`, `durationMinutes`, `releaseDate`, `genres` |
| `/movies/:id` | Field phim danh sách + `synopsis`, `trailerUrl` |
| `/showtimes` | `id`, `movieId`, `roomId`, `cinemaId`, `format`, `startsAt`, `endsAt`, `status`, `movie`, `cinema`, `room` |
| `/showtimes/:id` | Field suất danh sách + `seatPrices` |
| `/showtimes/:id/seat-map` | `roomId`, `seats`; mỗi ghế có `id`, `roomId`, `label`, `rowIndex`, `columnIndex`, `seatType`, `capacity` |
| `/combos` | `id`, `name`, `description`, `imageUrl`, `price` |

Object lồng: `genres[] = { id, name }`, `movie = { id, title, durationMinutes }`, `cinema = { id, name, city, address }`, `room = { id, name }`, `seatPrices[] = { seatType, amount }`. `movie.durationMinutes` trong suất phản ánh độ dài lịch `(endsAt - startsAt)` theo phút, để lịch sử suất không đổi theo lần sửa phim về sau.

Public không trả `isActive` hoặc timestamp quản trị. Chỉ trả field đã nêu, không trải toàn bộ record CSDL ra response. Riêng health check giữ format hiện có và không thuộc envelope nghiệp vụ TV2.

### API quản trị

Mỗi dòng CRUD dưới đây liệt kê đầy đủ method: `GET collection`, `POST collection`, `GET /:id`, `PATCH /:id`, `DELETE /:id`. Không triển khai PUT cập nhật toàn bộ resource thông thường.

| Resource | Collection route | Method | Quyền |
| --- | --- | --- | --- |
| Rạp | `/admin/cinemas` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin |
| Phòng | `/admin/rooms` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin; manager chỉ GET danh sách/chi tiết trong rạp mình |
| Thể loại | `/admin/genres` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin |
| Phim | `/admin/movies` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin |
| Bảng giá | `/admin/price-rules` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin |
| Combo | `/admin/combos` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin |
| Suất chiếu | `/admin/showtimes` | GET, POST, GET `/:id`, PATCH `/:id`, DELETE `/:id` | Admin; manager chỉ rạp mình |

| Method | Route | Quyền và ý nghĩa |
| --- | --- | --- |
| GET | `/admin/rooms/:id/seat-map` | Admin đọc sơ đồ quản trị |
| PUT | `/admin/rooms/:id/seat-map` | Admin thay toàn bộ sơ đồ, transaction; không sửa từng ghế bằng nhiều request |
| PATCH | `/admin/showtimes/:id/status` | Admin hoặc manager đúng rạp; body chỉ có `{ "status": "on_sale" }` hoặc trạng thái chuyển tiếp hợp lệ |

Manager chọn phim qua public `GET /movies` và chọn phòng qua `GET /admin/rooms`; chi tiết phòng có `formats`. Hai route đọc phòng luôn giới hạn theo rạp của manager, kể cả khi query yêu cầu rạp khác. UI chỉ cho chọn phòng hoạt động, và API tạo suất kiểm tra lại điều kiện này. Không cần thêm một bộ endpoint catalog riêng cho màn hình lập lịch.

DTO quản trị dùng field chi tiết public cho cinema/movie/combo và thêm `isActive`; genre giữ `id`, `name`. Room trả `id`, `cinemaId`, `name`, `formats`, `isActive`. PriceRule trả `id`, `cinemaId`, `format`, `seatType`, `amount`, `isActive`. Showtime trả DTO chi tiết suất, bao gồm draft với `seatPrices: []`; không có field `isActive` cho suất. Danh sách quản trị dùng cùng DTO của resource, riêng danh sách suất bỏ `seatPrices` như public.

POST trả 201 cùng DTO chi tiết mới tạo; PATCH trả 200 cùng DTO chi tiết sau sửa; PUT sơ đồ trả 200 với `{ data: { roomId, seats } }`. PATCH trạng thái trả 200 cùng DTO chi tiết suất, kể cả khi gửi lại đúng trạng thái hiện tại. Khi mở bán, DTO có đủ giá chốt cho mọi loại ghế trong phòng. DELETE trả 204, frontend không parse JSON body.

DELETE chỉ xóa khi không có phụ thuộc nghiệp vụ; suất chỉ xóa khi `draft`. Movie chưa có suất được gỡ các liên kết thể loại khi xóa; room chưa có suất được xóa cùng ghế con, trong một transaction. Các tham chiếu booking/vé luôn chặn xóa. Khi đã được sử dụng, trả 409 và dùng PATCH `isActive: false` với danh mục có cờ này. Việc tắt rạp/phòng/phim khi còn suất `on_sale` hoặc `started` bị chặn 409. Không triển khai cascade xóa suất/vé, hoặc tự hủy suất đã mở bán. Hủy vé theo chính sách là API của TV3.

### Route màn hình để frontend phối hợp

Đây là mapping dự kiến cho B8–B10 và người nhận frontend; không phải HTTP endpoint được tạo trong đợt backend.

| Route màn hình dự kiến | API cần dùng |
| --- | --- |
| `/` | `/movies`, `/cinemas` |
| `/movies` | `/movies`, `/genres`, `/cinemas`; filter giữ trong URL |
| `/movies/:id` | `/movies/:id`, `/showtimes?movieId=...` |
| `/showtimes` | `/cinemas`, `/showtimes` |
| `/admin/cinemas` | `/admin/cinemas`, `/admin/rooms` và endpoint sơ đồ phòng; màn hình gộp rạp/phòng theo menu hiện có |
| `/admin/movies`, `/admin/genres` | Resource tương ứng |
| `/admin/pricing` | `/admin/price-rules`, `/admin/combos`; màn hình gộp giá/combo theo menu hiện có |
| `/admin/showtimes` | `/admin/showtimes`, `/movies`, `/admin/rooms` |
| Trang chọn ghế của TV3 | `/showtimes/:id`, `/showtimes/:id/seat-map`, API trạng thái ghế TV3 |

B9 cần một trang chia sẻ render HTML phía server, ví dụ `/share/movies/:id`; đây là route dành cho đầu việc SSR sau khi chốt người làm. Trang này dùng cùng dữ liệu phim, escape nội dung và đo CSR/SSR theo yêu cầu; không chuyển SPA chính sang Next.js hoặc full stack framework.

## Mô hình dữ liệu và request

TV2 sở hữu schema dưới đây trong `cinema_core`. API dùng field camelCase, CSDL dùng snake_case theo [thiết kế dữ liệu](tv2-data-design.md). `cinemaId` của suất và `capacity` của ghế là field suy ra, không lưu lặp và không nhận từ client. Schema Zod/OpenAPI khi triển khai phải giữ đúng required/nullable và giới hạn bên dưới.

| Entity | Field API chính | Quan hệ và ràng buộc |
| --- | --- | --- |
| Cinema | `id`, `name`, `city`, `address`, `isActive` | Có nhiều room và price rule |
| Room | `id`, `cinemaId`, `name`, `formats`, `isActive` | Tên duy nhất trong rạp; `cinemaId` không đổi sau tạo; `formats` là tập không rỗng từ enum format |
| Seat | `id`, `roomId`, `label`, `rowIndex`, `columnIndex`, `seatType`, `capacity` | Nhãn và vị trí duy nhất trong phòng; chỉ số từ 0; `capacity` do server suy ra |
| Genre | `id`, `name` | Tên duy nhất; quan hệ nhiều-nhiều với movie qua `movie_genres` |
| Movie | `id`, `title`, `synopsis`, `durationMinutes`, `releaseDate`, `posterUrl`, `trailerUrl`, `genres`, `isActive` | POST/PATCH dùng `genreIds`; `durationMinutes` nguyên dương; `trailerUrl` nullable |
| PriceRule | `id`, `cinemaId`, `format`, `seatType`, `amount`, `isActive` | Unique `(cinemaId, format, seatType)`; `amount` nguyên dương |
| Combo | `id`, `name`, `description`, `imageUrl`, `price`, `isActive` | Toàn hệ thống; `price` nguyên dương; không tồn kho |
| Showtime | `id`, `movieId`, `roomId`, `cinemaId`, `format`, `startsAt`, `endsAt`, `status`, `seatPrices` | `cinemaId`, `endsAt`, `status` do server gán khi tạo; giá từ `showtime_prices` |
| ShowtimePrice | `showtimeId`, `seatType`, `amount` | Unique `(showtimeId, seatType)`; snapshot giá khi mở bán; không có CRUD độc lập |

POST danh mục yêu cầu các field nghiệp vụ tương ứng, trừ `id`, timestamp, field suy ra và `isActive` mặc định true. `posterUrl`, `imageUrl` là URL hợp lệ; không nhận file nhị phân. `genres` trong response là mảng `{ id, name }`; `genreIds` là mảng UUID không trùng trong request. Với showtime chỉ nhận `movieId`, `roomId`, `format`, `startsAt`; không nhận giá, trạng thái hay `cinemaId` do client tự khai.

Các field catalog trong PATCH giới hạn như POST, cộng `isActive` khi entity hỗ trợ; room không cho đổi `cinemaId`. PATCH suất chỉ cho đổi các field tạo suất khi còn draft. Không sửa phòng/giờ/phim/định dạng hay giá khi đã mở bán. Không đổi thời lượng phim khi còn suất draft/on_sale/started; không bỏ định dạng của phòng nếu bất kỳ suất nào còn tham chiếu, kể cả completed, theo FK của mô hình logic v1. Vi phạm trả 409 `RESOURCE_IN_USE`.

### Field request và giới hạn

| Resource | Field bắt buộc trong POST | Optional/default |
| --- | --- | --- |
| Cinema | `name`, `city`, `address` | `isActive: true` |
| Room | `cinemaId`, `name`, `formats` | `isActive: true` |
| Genre | `name` | Không có |
| Movie | `title`, `synopsis`, `durationMinutes`, `releaseDate`, `posterUrl`, `genreIds` | `trailerUrl: null`, `isActive: true` |
| PriceRule | `cinemaId`, `format`, `seatType`, `amount` | `isActive: true` |
| Combo | `name`, `description`, `imageUrl`, `price` | `isActive: true` |
| Showtime | `movieId`, `roomId`, `format`, `startsAt` | Server gán ID, endsAt, draft và giá rỗng |

Chuỗi được trim và không rỗng: tên rạp/thành phố/combo tối đa 100 ký tự, địa chỉ 300, tên phòng/thể loại 80, tên phim 200, nhãn ghế 20. Synopsis 1–5.000 ký tự, mô tả combo 1–1.000 ký tự. URL chỉ HTTP/HTTPS, dài tối đa 2.048 ký tự. `durationMinutes` nguyên dương; `releaseDate` là ngày có thật dạng `YYYY-MM-DD`; `genreIds` có 1–10 UUID không trùng và tồn tại. `formats` có 1–3 giá trị hợp lệ không trùng. `trailerUrl` là field duy nhất nhận null trong các body danh mục này; field còn lại không nhận null.

PUT sơ đồ yêu cầu mảng `seats` tối đa 500 phần tử, mỗi phần tử có `label`, `rowIndex`, `columnIndex`, `seatType`, không nhận ID/capacity từ client. Row/column là số nguyên 0–49; mảng rỗng cho phép khi phòng chưa có suất mở bán, nhưng phòng rỗng không thể mở bán suất. PATCH có cùng kiểu/giới hạn như POST, mọi field là optional nhưng phải có ít nhất một field và vẫn áp dụng kiểm tra quan hệ sau khi ghép dữ liệu cũ/mới.

Default trong bảng chỉ áp dụng cho POST. PATCH không áp lại default của POST: bỏ `isActive` không tự bật tài nguyên, bỏ `trailerUrl` không xóa URL cũ. Khi gửi `genreIds` hoặc `formats`, mảng mới thay toàn bộ mảng cũ; không hỗ trợ tự cộng/trừ từng phần tử. PUT sơ đồ thay cả document, không ghép thêm ghế vào sơ đồ cũ.

Trong CSDL, formats lưu ở `room_formats(room_id, format)`, genres lưu qua `movie_genres`; không thêm cột mảng vào rooms/movies. Service dựng lại mảng theo DTO và cập nhật các liên kết theo phần chênh lệch, giữ nguyên khóa còn được tham chiếu. Đây là thay đổi lưu trữ, không thêm route hoặc đổi body/response API.

Các ID tham chiếu không tồn tại hoặc ngoài phạm vi được phép trả 404; tên/tổ hợp unique bị trùng trả 409. Trường hợp body sai kiểu/giới hạn, ID sai cú pháp hoặc genreIds trùng phần tử trả 400. Backend quản lý timestamp CSDL, không nhận timestamp quản trị từ client.

### Ví dụ tạo suất và đọc chi tiết

```http
POST /admin/showtimes
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "movieId": "11111111-1111-4111-8111-111111111111",
  "roomId": "22222222-2222-4222-8222-222222222222",
  "format": "2D",
  "startsAt": "2026-12-20T19:30:00+07:00"
}
```

Response tạo mới là 201, `status: "draft"`, `seatPrices: []`. Sau khi mở bán, ví dụ `GET /showtimes/:id` trả:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "movieId": "11111111-1111-4111-8111-111111111111",
    "roomId": "22222222-2222-4222-8222-222222222222",
    "cinemaId": "44444444-4444-4444-8444-444444444444",
    "format": "2D",
    "startsAt": "2026-12-20T12:30:00.000Z",
    "endsAt": "2026-12-20T14:30:00.000Z",
    "status": "on_sale",
    "movie": { "id": "11111111-1111-4111-8111-111111111111", "title": "Phim mẫu", "durationMinutes": 120 },
    "cinema": { "id": "44444444-4444-4444-8444-444444444444", "name": "Rạp Trung Tâm", "city": "Hồ Chí Minh", "address": "Địa chỉ mẫu" },
    "room": { "id": "22222222-2222-4222-8222-222222222222", "name": "Phòng 1" },
    "seatPrices": [
      { "seatType": "standard", "amount": 90000 },
      { "seatType": "vip", "amount": 110000 },
      { "seatType": "double", "amount": 180000 }
    ]
  }
}
```

Các trường trong ví dụ là field bắt buộc của DTO chi tiết. DTO danh sách suất giữ cùng thông tin nhận diện, thời gian, trạng thái và tóm tắt `movie/cinema/room`, bỏ `seatPrices`; chi tiết draft quản trị có mảng giá rỗng. Phim danh sách trả `id`, `title`, `posterUrl`, `durationMinutes`, `releaseDate`, `genres`; chi tiết thêm `synopsis`, `trailerUrl`. DTO quản trị bổ sung `isActive` của danh mục. Không tự trả mọi cột CSDL.

### Ví dụ thay sơ đồ và đọc ghế

```json
{
  "seats": [
    { "label": "A1", "rowIndex": 0, "columnIndex": 0, "seatType": "standard" },
    { "label": "A2", "rowIndex": 0, "columnIndex": 1, "seatType": "vip" },
    { "label": "B1-B2", "rowIndex": 1, "columnIndex": 0, "seatType": "double" }
  ]
}
```

Body trên dành cho PUT sơ đồ. Server cấp ID; response `{ "data": { "roomId": "...", "seats": [...] } }`, mỗi ghế thêm `id`, `roomId`, `capacity`. Khoảng trống là vị trí không có ghế. Ghế đôi chiếm một ô logic, frontend vẽ biểu tượng ghế đôi; không cần mô hình tọa độ hay kích thước tự do.

`double` là một đơn vị tồn kho không tách lẻ, `capacity: 2`, `amount` là tiền cho cả đôi. Ghế khác có `capacity: 1`. TV3 không nhân đôi giá lần nữa; TV4 tính lấp đầy theo tổng capacity nếu thống kê số người, phân biệt với số đơn vị ghế bán.

Thay sơ đồ chỉ được khi phòng chưa có suất nào từng mở bán; toàn bộ kiểm tra và thay ghế nằm trong transaction có khóa phòng. ID ghế giữ ổn định sau mở bán, kể cả suất đã hoàn thành. Không cần cơ chế phiên bản sơ đồ trong scope này.

## Quy tắc suất chiếu và giá

### Lịch và trạng thái

- `endsAt = startsAt + durationMinutes` được lưu khi tạo/sửa draft. Dọn phòng cố định **15 phút**; khoảng chiếm phòng là `[startsAt, endsAt + 15 phút)`. Hai suất liền nhau đúng biên được phép; kiểm tra tất cả lịch còn tồn tại trong phòng.
- Tạo/sửa draft phải có giờ bắt đầu trong tương lai; format thuộc `room.formats`; phim/rạp/phòng đang hoạt động. Không nhận `endsAt` từ client.
- Đề xuất chống ghi đồng thời: transaction ở mức READ COMMITTED khóa hàng room trước, rồi kiểm tra overlap và ghi suất. Khi chuyển phòng, khóa hai room theo thứ tự ID thống nhất, sau đó khóa showtime và kiểm tra lại. Thay sơ đồ, tạo/sửa/xóa lịch và mở bán cùng tuân thủ khóa phòng; không chỉ khóa những suất overlap vì khi chưa có suất sẽ không khóa được gì.
- Cách dùng khóa trên là lựa chọn triển khai của dự án dựa trên [cơ chế row lock của PostgreSQL 17](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS). Bắt buộc có test concurrent để kiểm chứng mọi đường ghi đều tuân thủ.

| Chuyển trạng thái | Điều kiện | Ai kích hoạt |
| --- | --- | --- |
| `draft → on_sale` | Chưa đến giờ chiếu; rạp/phòng/phim hoạt động; sơ đồ có ghế; không trùng lịch; đủ giá cho các loại ghế có trong phòng | Admin hoặc manager đúng rạp |
| `on_sale → started` | `now >= startsAt` | Job của TV2; endpoint trạng thái cũng áp dụng cùng điều kiện |
| `started → completed` | `now >= endsAt` | Job của TV2; endpoint trạng thái cũng áp dụng cùng điều kiện |

Không lùi hoặc nhảy trạng thái. PATCH lại đúng trạng thái hiện tại trả 200 và không tạo thêm snapshot. Khi service đã dừng qua nhiều mốc giờ, job lần lượt áp dụng những bước hợp lệ để bắt kịp trạng thái.

Job đơn giản trong tiến trình API, chạy lúc khởi động và mỗi 30 giây; update có điều kiện và có thể gọi lại an toàn, không cần queue/cron service mới. Timer được dọn khi shutdown và không tự chạy trong unit test. Dù job cập nhật chậm, mọi thao tác giữ ghế/đặt vé phải kiểm tra cả `status === on_sale` lẫn `now < startsAt`. Booking/payment đến muộn xử lý theo chính sách TV3; không mở bán lại suất để nhận webhook.

### Giá và snapshot

Đề bài bắt buộc quản lý/cấu hình bảng giá tại [yêu cầu chức năng](../REQUIREMENTS.md) và kiểm thử tính giá tại mục 3.2; [task B4](../scripts/tasks.tsv) giao TV2 phần này. Đề bài không quy định giá cuối tuần/ngày lễ, công thức theo tổ hợp hay thời điểm chốt giá. Các quy tắc dưới đây là phương án triển khai tối giản để đáp ứng chức năng và giữ dữ liệu đặt vé nhất quán, không phải nguyên văn yêu cầu giảng viên.

Giá là bảng tra cố định `(cinemaId, format, seatType) → amount`. Chưa có phụ phí cuối tuần, ngày lễ, giờ cao điểm, discount hay quy tắc cộng dồn. Hàm thuần của TV2 tính tiền các đơn vị ghế từ loại ghế và bảng giá; thiếu giá là lỗi, không mặc định 0. Tiền combo, đơn hàng và hoàn tiền thuộc TV3.

Khi mở bán, copy giá cho các loại ghế trong phòng sang `showtime_prices` trong cùng transaction với chuyển trạng thái. Sau đó chỉnh/ngừng dùng bảng giá chỉ tác động suất mở bán sau này; không sửa giá của suất đang bán. Bản snapshot này nhỏ và cần để giá frontend, booking và kiểm thử thống nhất; không xây hệ thống version giá tổng quát.

TV3 đọc giá ghế từ snapshot suất, đọc giá combo hiện hành trong transaction tạo đơn rồi lưu giá từng item vào booking. Thay đổi combo sau đó không sửa số tiền của đơn cũ. Trình duyệt không quyết định giá dù có gửi số tiền lên.

## Giao tiếp giữa các module và thành viên

### Auth và phạm vi rạp

Đề xuất TV1 cung cấp `req.auth = { userId, role, cinemaId }`; `cinemaId` nullable đối với customer/admin và là một rạp với manager/staff. Nếu auth đã có giao diện khác khi M0 diễn ra, thống nhất một lần rồi cập nhật hợp đồng, không tạo thêm actor format riêng trong TV2.

Thứ tự xử lý route bảo vệ: xác thực → vai trò → validation path/query/body → lấy tài nguyên và kiểm tra rạp → nghiệp vụ → response. Với POST/PATCH có `roomId`, rạp phải được suy từ room trong CSDL và kiểm tra lại cả room cũ lẫn mới. Không tin `cinemaId` từ body để cấp quyền. Query danh sách của manager luôn có điều kiện rạp; tài nguyên cá nhân ngoài rạp trả 404, vai trò không được dùng chức năng trả 403.

Admin quản lý mọi danh mục. Manager quản lý suất chiếu của rạp mình và chỉ đọc phòng để lập lịch; staff không được quản lý catalog/suất. Không mở quyền sửa phòng, bảng giá hoặc phim toàn hệ thống cho manager chỉ vì route có chữ admin.

### Booking và trạng thái ghế

| TV2 sở hữu | TV3 sở hữu |
| --- | --- |
| `rooms`, `seats`, `showtimes`, `showtime_prices`, `combos` | Giữ ghế theo suất, booking, booking items, vé và trạng thái check-in |
| GET `/showtimes/:id/seat-map` trả sơ đồ tĩnh | Đề xuất GET `/showtimes/:id/seats` trả trạng thái theo seat ID; TV3 chốt method/body các API giữ ghế/booking trong C3 |
| Cấu trúc ghế, capacity, giá, thời điểm bán | `available/held/booked`, hạn giữ, polling, chống đặt trùng, quy tắc ghế lẻ |

TV3 không thêm cột `isBooked` vào `seats`, vì cùng ghế được dùng qua nhiều suất. Frontend ghép hai nguồn theo `seatId`; trạng thái tải lại qua polling do TV3/FE thực hiện. WebSocket là mở rộng.

Các module cùng ở `services/api`, cùng sở hữu CSDL lõi theo phạm vi module; gọi hàm JavaScript và truyền Knex transaction, không gọi HTTP vòng về chính service. TV2 cung cấp giao diện nội bộ dự kiến:

```js
getBookableShowtime({ showtimeId, trx, now })
// Khóa showtime bằng FOR SHARE trong transaction của caller;
// kiểm tra status/thời gian, đọc room, seats và showtime_prices.
// Trả { showtime, seats, seatPrices }; không giữ ghế hay commit hộ caller.

getActiveCombos({ comboIds, trx })
// Trả ID, tên và giá hiện hành; báo lỗi nếu thiếu hoặc không hoạt động.

calculateSeatSubtotal({ seatTypes, seatPrices })
// Hàm thuần, một phần tử seatTypes tương ứng một đơn vị ghế.
// Trả số nguyên VND; double đã có giá cho cả đôi.
```

TV3 chịu trách nhiệm transaction giữ/đặt ghế và khóa dữ liệu tồn kho của mình sau khi lấy ngữ cảnh suất. Không gọi hàm trên mà bỏ `trx` trong đường ghi booking. Các tác vụ có cả phòng và suất khóa theo thứ tự room rồi showtime; booking chỉ khóa showtime rồi dữ liệu booking, không quay lại khóa room. Giá trị trả từ context chỉ hợp lệ cho quyết định ghi trong transaction đó. TV2 không nhận giữ ghế thay TV3.

FK booking dự kiến dùng `showtime_id`, item ghế dùng `seat_id`, item combo dùng `combo_id`; tên và ownership cuối cùng chốt cùng TV3 tại M0. TV4 đọc báo cáo từ giá snapshot trong booking/payment, không tính doanh thu lại bằng `price_rules` hiện tại.

### Frontend và OpenAPI

Frontend tách URL server khỏi route màn hình, dùng API client TV4 và schema/DTO thống nhất. Sau mutation, invalidate danh sách/chi tiết tương ứng; thao tác mở bán còn invalidate lịch public. Cache sơ đồ tĩnh tách khỏi trạng thái giữ ghế, không dùng sơ đồ cache làm bằng chứng ghế còn trống.

API client hiện trả nguyên JSON envelope, không tự lấy field data: kết quả query `result.data` là `{ data, pagination }`. DataTable nhận `rows={result.data?.data ?? []}` và `total={result.data?.pagination?.total ?? 0}`. Client xử lý DELETE 204 thành null, tương thích hợp đồng. ApiError chấp nhận details optional; TV2 vẫn dùng lỗi `{ code, message }` hiện tại, chưa thêm cấu trúc lỗi field riêng.

Dùng queryKeys có sẵn cho danh sách public. Khi làm trang admin, dùng namespace riêng, ví dụ `['admin', ...queryKeys.movies.list(table.query)]`, tránh dùng cùng key cho public/admin có route và DTO khác nhau. Các key cho room/genre/combo bổ sung khi triển khai màn hình tương ứng. AuthContext hiện là bộ khung; backend vẫn phải đợi middleware thật của TV1 để nghiệm thu route bảo vệ.

TV2 cung cấp schema request/response và example trong từng module; TV3 ghép vào generator OpenAPI 3.1 và Swagger UI. Không duy trì một file Swagger viết tay song song làm nguồn chân lý. Đổi route, field, enum, filter hoặc ý nghĩa giá/ghế sau M0 phải cập nhật hợp đồng, schema và những nơi gọi bị ảnh hưởng trong cùng đợt thay đổi; báo cho thành viên đang tích hợp trước khi merge.

## Nội dung nhóm cần chốt ở M0

- [x] Người dùng xác nhận làm backend trước; B8–B10 vẫn do TV2 làm sau. Ngân sách frontend sẽ lập riêng.
- [ ] Prefix route, envelope response/lỗi/phân trang và các field enum trong tài liệu.
- [ ] TV1 xác nhận actor format, middleware và ma trận quyền; TV3 xác nhận API/schema chung.
- [ ] Manager chỉ quản lý suất và được đọc phòng trong rạp mình để lập lịch.
- [x] Người dùng chốt giá cố định theo rạp/format/loại ghế, snapshot lúc mở bán; ghế đôi tính giá cho cả cặp.
- [x] Người dùng chấp nhận khóa sơ đồ sau khi phòng từng có suất mở bán, kể cả khi các suất đã kết thúc.
- [x] Người dùng chọn tự chuyển trạng thái suất theo giờ bằng job mỗi 30 giây.
- [x] Người dùng chốt khoảng dọn phòng cố định 15 phút.
- [ ] Nhóm xác nhận giới hạn sơ đồ 500 ghế.
- [ ] Ranh giới sơ đồ tĩnh/trạng thái ghế; các FK và giao diện transaction giữa TV2–TV3.
- [ ] Các màn hình dùng UUID trong URL; cách giao schema và JSON mock trước khi API thật hoàn thành.

Sau khi thống nhất, ghi ngày và quyết định thay đổi ngay trong PR của tài liệu này. Nếu thay một lựa chọn, cập nhật tất cả bảng route, ví dụ và test liên quan; không để frontend phải đoán giữa nhiều phiên bản hợp đồng.
