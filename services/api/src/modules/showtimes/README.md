# B5/B6 · Suất chiếu

Module TV2 dùng `showtimes`, `showtime_prices` và các bảng catalog B1. Không thêm migration hoặc dependency. [Hợp đồng TV2](../../../../../docs/tv2/api.md) · [Thiết kế CSDL](../../../../../docs/tv2/database.md) · [OpenAPI B5](../../../../../docs/tv2/openapi-b5.json).

## Endpoint

Các path dưới đây tương đối với base `/api`: `/showtimes` có URL đầy đủ `/api/showtimes`. SPA dùng `VITE_API_URL=/api` và gọi `api.get('/showtimes')`. [Cấu hình và kiểm tra proxy](../../../../../docs/tv2/runbook.md#base-url-và-proxy-frontend)

| Method | Path | Quyền và hành vi |
| --- | --- | --- |
| GET | `/admin/showtimes` | Admin hoặc manager đúng rạp; phân trang, `cinemaId/roomId/status/movieId/date/format/timeFrom/timeTo`, sort `startsAt:asc/desc` |
| POST | `/admin/showtimes` | Tạo draft với `movieId, roomId, format, startsAt` |
| GET/PATCH/DELETE | `/admin/showtimes/:id` | Đọc theo scope; chỉ sửa/xóa draft; kiểm tra cả phòng cũ/mới |
| PATCH | `/admin/showtimes/:id/status` | `{ status }`; một bước hợp lệ, đúng giờ; gửi lại trạng thái hiện tại không ghi lại giá |
| GET | `/showtimes/:id` | Public đọc suất không phải draft, phim/phòng/rạp còn active; trả giá snapshot |
| GET | `/showtimes/:id/seat-map` | Sơ đồ tĩnh, không có trạng thái giữ/đặt ghế |

B6 đã có GET `/showtimes` public, nhận `movieId/cinemaId/date/format/timeFrom/timeTo`, chỉ trả `on_sale` chưa tới giờ với phim/phòng/rạp active. Filter phim theo suất và filter lịch nâng cao đã có code. Query lặp/field lạ, PATCH rỗng hoặc field do server tính trả 400. Input thời điểm có `Z` hoặc offset và được chuẩn hóa UTC mili giây trước khi lưu.

Middleware TV1 xác minh JWT trên `/api/admin/*` và cung cấp `req.auth = { userId, role, cinemaId }`. Thiếu hoặc sai token nhận 401, sai vai trò nhận 403. Manager đọc hoặc thao tác ngoài rạp nhận 404.

## Tìm kiếm B6

Danh sách dùng `page/pageSize` mặc định 1/20, pageSize tối đa 100, sort `startsAt:asc/desc` rồi `id asc`. `date` là ngày Việt Nam; `timeFrom/timeTo` dùng HH:mm, phải đi theo cặp cùng date, gồm đầu/bỏ cuối và không qua đêm. PostgreSQL chuyển biên bằng `AT TIME ZONE 'Asia/Ho_Chi_Minh'`, không biến đổi cột starts_at hoặc phụ thuộc timezone session.

Lịch admin giữ mọi trạng thái theo scope. Public list lấy một mốc giờ PostgreSQL cho count/rows, chỉ trả suất `startsAt > mốc giờ`, kể cả khi job chưa kịp chuyển trạng thái. Danh sách dùng JOIN/DTO B5, không tải giá hoặc gọi helper booking theo từng dòng. Chi tiết vẫn đọc started/completed. `now` tùy chọn ở router/service chỉ phục vụ test; production đọc đồng hồ DB.

## Lịch, khóa và snapshot

- Server tính `endsAt` từ thời lượng phim. Cả draft và các trạng thái khác chiếm phòng trong `[startsAt, endsAt + 15 phút)`. Hai khoảng chạm biên hợp lệ.
- Ghi lịch khóa hàng phòng trước. Chuyển phòng khóa phòng cũ/mới theo UUID tăng dần, rồi khóa và đọc lại suất. Nếu suất đã bị chuyển phòng trong lúc chờ, trả 409 `RESOURCE_IN_USE` để caller đọc lại và thử lại, không lấy thêm khóa trái thứ tự.
- Kiểm tra active/format/thời lượng dưới khóa phòng, khóa chia sẻ rạp/phim. Tạo/sửa chỉ dùng tài nguyên active và format được phòng hỗ trợ. Phim có draft vẫn được B4 bảo vệ khỏi thay thời lượng.
- Mở bán cần giờ tương lai, phòng có ghế và đủ rule active cho các loại ghế thực có trong phòng. Giữ khóa chia sẻ rule theo ID tăng dần; lấy `clock_timestamp()` sau khi chờ khóa rồi kiểm tra giờ. Chốt giá và chuyển `on_sale` cùng transaction.
- Snapshot không đổi khi sửa catalog hoặc gửi lại trạng thái hiện tại. Ghế đôi có một đơn giá cho cả cặp. B3 khóa thay sơ đồ sau khi phòng có suất từng mở bán, giữ seat ID cho TV3.
- Chuyển thủ công chỉ `draft → on_sale → started → completed`; `started` không trước `startsAt`, `completed` không trước `endsAt`. Mã 409 gồm `SHOWTIME_OVERLAP`, `RESOURCE_IN_USE`, `INVALID_SHOWTIME_TRANSITION`, `PRICE_RULE_MISSING`, `SEAT_MAP_EMPTY`.

## Helper bàn giao TV3

```js
import { getBookableShowtime } from './service.js';

const showtime = await getBookableShowtime({ showtimeId, trx });
// showtime: DTO chi tiết, gồm roomId/cinemaId và seatPrices đã chốt.
// TV3 tiếp tục kiểm tra/khóa ghế và ghi hold/đơn trong cùng trx.
```

`trx` phải là transaction Knex do caller mở. Helper khóa chia sẻ riêng hàng suất đến khi caller commit/rollback; kiểm tra `on_sale`, tài nguyên active, chưa tới giờ chiếu và snapshot đủ giá cho các loại ghế trong phòng. Không tìm thấy trả 404; không thể đặt trả 409 `SHOWTIME_NOT_BOOKABLE`; thiếu giá trả 409 `PRICE_RULE_MISSING`.

Helper đọc giờ PostgreSQL sau khi có khóa. `now` tùy chọn là callback `() => Date` chỉ phục vụ kiểm thử, được gọi sau khi khóa. D5 và D6 gọi helper trong transaction, khóa suất trước dữ liệu hold/đơn và kiểm tra lại thời hạn sau khi chờ các khóa tiếp theo.

## Job và shutdown

`startShowtimeJob` chạy ngay khi API khởi động và mỗi 30 giây, không chạy chồng trong cùng process. Job khóa suất đến hạn theo ID, dùng `SKIP LOCKED` để bỏ qua suất đang có transaction khác và xử lý ở lượt sau. Lấy giờ sau khóa, chuyển `on_sale → started → completed`, hoặc bắt kịp tới `completed` khi đã qua giờ kết thúc. Không mở bán draft hay sửa giá.

Nhiều process phối hợp bằng khóa DB. `stop()` xóa timer và đợi lượt đang chạy; server dừng job trước khi đóng pool DB. Lỗi được log và lượt sau tiếp tục. Trạng thái job có thể trễ một chu kỳ; booking luôn kiểm tra giờ thật, không chỉ dựa vào status.

## Kiểm tra

Từ gốc repo:

```powershell
npm.cmd run openapi:generate:b5 -w services/api
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b5 -w services/api
```

Test DB dùng schema tạm riêng trong `cinema_test`, kiểm tra HTTP, scope, rollback, cạnh tranh lập lịch/mở bán, khóa phim/phòng/giá và helper booking. Test mặc định kiểm tra schema, state machine, lifecycle job và OpenAPI B5 khớp generator; bước `npm test` hiện có trong CI chạy luôn kiểm tra đặc tả B5. B6 bổ sung `test/search.test.js` và `test/database/search.test.js` cho filter, biên thời gian, phân trang, scope và số query không tăng theo kích thước trang. Cần chạy test để xác minh; fixture không chứng minh JWT thật hoặc caller booking/E2E nghiệp vụ.
