# Catalog · B4/B6 · TV2

CRUD thể loại, phim, bảng giá và combo. Dùng các bảng B1 `genres`, `movies`, `movie_genres`, `price_rules`, `combos`; đọc `cinemas` và `showtimes` để kiểm tra tham chiếu/nghiệp vụ. Không cần migration mới. Router → controller → service; mọi thao tác ghi dùng transaction.

[Hợp đồng API](../../../../../docs/tv2/api.md) · [Thiết kế CSDL](../../../../../docs/tv2/database.md) · [OpenAPI B4](../../../../../docs/tv2/openapi-b4.json)

## Endpoint

Các path dưới đây tương đối với base `/api`: `/movies` có URL đầy đủ `/api/movies`. SPA dùng `VITE_API_URL=/api` và gọi `api.get('/movies')`. [Cấu hình và kiểm tra proxy](../../../../../docs/tv2/runbook.md#base-url-và-proxy-frontend)

| Method | Path | Quyền |
| --- | --- | --- |
| GET | `/genres` | Public |
| GET | `/movies`, `/movies/:id` | Public, chỉ phim active |
| GET | `/combos` | Public, chỉ combo active |
| GET/POST | `/admin/genres`, `/admin/movies`, `/admin/price-rules`, `/admin/combos` | Admin |
| GET/PATCH/DELETE | Các collection quản trị ở trên + `/:id` | Admin |

TV1 gắn middleware xác thực trước `createCatalogRouter({ db })`, cung cấp `req.auth = { userId, role, cinemaId }` đã xác minh. B4 chỉ cho admin quản trị; manager/staff/customer nhận 403. Server chưa tích hợp A6 trả 401 trên route quản trị, kể cả khi gửi bearer token. Auth fixture chỉ nằm trong test.

## Quy tắc

- Zod strict từ chối body/query lạ, query lặp và PATCH rỗng. Tiền/thời lượng là số nguyên dương trong miền integer PostgreSQL. URL chỉ HTTP/HTTPS. `genreIds` có 1–10 UUID duy nhất sau chuẩn hóa chữ thường.
- POST mặc định active, phim có trailer null. PATCH giữ field bị bỏ qua; `genreIds` được thay toàn bộ trong transaction và phải tham chiếu đủ thể loại tồn tại. Thể loại trả theo tên rồi ID, tải một batch cho cả trang phim.
- Danh sách phân trang, sort theo danh sách cho phép và thêm ID ổn định. Phim hỗ trợ `q`/`genreId`; `%`, `_` và `\` trong `q` là ký tự thường. Ngày phát hành trả `YYYY-MM-DD`, không chuyển timezone. B6 bổ sung `cinemaId/date/format/timeFrom/timeTo` cho public movies. Khi có filter suất, mọi điều kiện phải khớp cùng một suất `on_sale` tương lai của phim/phòng/rạp active; EXISTS giữ mỗi phim một lần và tổng đúng. Không gửi filter suất vẫn có phim chưa có lịch. Admin movies giữ query cũ.
- `date` lọc giờ bắt đầu theo ngày Việt Nam; `timeFrom/timeTo` dùng HH:mm, gửi theo cặp cùng date, gồm đầu/bỏ cuối và không qua đêm. Biên ngày được PostgreSQL chuyển theo `Asia/Ho_Chi_Minh`, không phụ thuộc timezone máy. Autocomplete dùng `/movies?q=...&pageSize=8`.
- Xóa genre còn liên kết hoặc phim có suất ở bất kỳ trạng thái nào trả 409. Phim chưa có suất được xóa cùng liên kết thể loại trong một transaction; FK do module khác thêm vẫn chặn và rollback toàn bộ.
- Khóa phim trước khi sửa. Chặn thay đổi thời lượng nếu có suất chưa completed; gửi lại đúng thời lượng hiện tại vẫn được phép. Chặn tắt phim có suất on_sale/started. Sửa phim sau khi suất completed không thay giờ kết thúc lịch cũ.
- Giá duy nhất theo rạp × định dạng × loại ghế, kể cả rule inactive. Sửa/xóa rule không đổi `showtime_prices`; snapshot lúc mở bán thuộc B5. Xóa combo đã có FK booking trả 409; tắt combo chỉ ngăn đơn mới.
- B5 phải giữ khóa chia sẻ phim trước khi kiểm tra active/thời lượng đến khi ghi lịch/mở bán xong. Khi snapshot giá, giữ khóa chia sẻ các rule được đọc. B4 không triển khai router/job B5.

## Helper cho TV3

`calculateSeatSubtotal({ seatTypes, seatPrices })` từ `pricing.js` là hàm thuần, nhận loại của từng đơn vị ghế và mảng `{ seatType, amount }` từ snapshot suất, trả số nguyên VND. `double` tính một lần theo giá cả cặp; mảng ghế rỗng trả 0. Input sai hoặc giá trùng loại trả 400 `VALIDATION_ERROR`; thiếu giá cần dùng trả 409 `PRICE_RULE_MISSING`. Hàm không đọc giá catalog, số lượng combo hay trạng thái ghế.

`getActiveCombos({ comboIds, trx })` từ `service.js` yêu cầu transaction Knex của caller. UUID phải hợp lệ và không trùng; mảng rỗng hợp lệ. Hàm khóa chia sẻ các combo theo ID tăng dần, trả DTO public theo thứ tự ID trong input và giữ khóa đến khi caller commit/rollback. Thiếu hoặc inactive một combo trả 404, không trả kết quả một phần. TV3 kiểm tra số lượng, dùng giá trả về và ghi snapshot đơn ngay trong transaction đó.

Hai helper catalog đã có phía TV2; chưa có caller booking và chưa xác nhận tích hợp D5/D6. B5 đã cung cấp `getBookableShowtime` trong [module suất chiếu](../showtimes/README.md), chờ TV3 review/tích hợp. Quy tắc khóa suất trước dữ liệu giữ ghế và helper combo cần được TV3 tuân thủ khi tích hợp.

## Kiểm tra và OpenAPI

Từ gốc repo:

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b4 -w services/api
```

Test DB tự migrate/dọn schema tạm trong `cinema_test`, không dùng dữ liệu dev. Có ca HTTP thành công/lỗi cho các endpoint, quyền, rollback, FK, giữ snapshot, tránh N+1 và cạnh tranh khóa phim/combo. B6 bổ sung `test/search.test.js` và `test/database/search.test.js` cho filter cùng suất, biên thời gian, phân trang và batch thể loại. Đây là phạm vi test đã viết, cần chạy để xác minh; chưa phải kiểm thử JWT thật hoặc E2E Docker Compose.

Khi sửa schema, chạy `npm.cmd run openapi:generate:b4 -w services/api` và commit `docs/tv2/openapi-b4.json` cùng code. CI kiểm tra đồng bộ. TV3 dùng `buildCatalogOpenApi()` từ `openapi.js` cùng `buildCinemaOpenApi()` của B3 để ghép paths/tags vào đặc tả chung; cả hai dùng bearerAuth và envelope ApiError. Chưa có Swagger UI chung D1.
