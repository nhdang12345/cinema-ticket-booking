# Cinemas · B3 · TV2

CRUD rạp, phòng và thay toàn bộ sơ đồ ghế tĩnh. Dùng các bảng `cinemas`, `rooms`, `room_formats`, `seats`; đọc `showtimes` để bảo vệ dữ liệu đã có lịch. Router → controller → service; service dùng Knex và transaction cho mọi thao tác ghi.

## Endpoint

Các path dưới đây tương đối với base `/api`: `/cinemas` có URL đầy đủ `/api/cinemas`. SPA dùng `VITE_API_URL=/api` và gọi `api.get('/cinemas')`. [Cấu hình và kiểm tra proxy](../../../../../docs/tv2/runbook.md#base-url-và-proxy-frontend)

| Method | Path | Quyền |
| --- | --- | --- |
| GET | `/cinemas`, `/cinemas/:id` | Public, chỉ rạp active |
| GET/POST | `/admin/cinemas` | Admin |
| GET/PATCH/DELETE | `/admin/cinemas/:id` | Admin |
| GET | `/admin/rooms`, `/admin/rooms/:id` | Admin, manager đúng rạp |
| POST | `/admin/rooms` | Admin |
| PATCH/DELETE | `/admin/rooms/:id` | Admin |
| GET/PUT | `/admin/rooms/:id/seat-map` | Admin |

[Hợp đồng](../../../../../docs/tv2/api.md) · [OpenAPI sinh từ Zod](../../../../../docs/tv2/openapi-b3.json)

TV1 gắn middleware xác thực trước `createCinemaRouter({ db })`, cung cấp `req.auth = { userId, role, cinemaId }` đã xác minh. Router kiểm tra vai trò và service giới hạn truy vấn phòng theo `cinemaId` của manager. Khi chưa tích hợp A6, server trả 401 cho mọi route quản trị, kể cả gửi bearer token. Chỉ fixture test mới gắn `req.auth`; không có auth giả trong server.

## Ràng buộc

- Danh sách phân trang, sort name trong danh sách cho phép, thêm id ổn định; DTO không trả cột nội bộ. Room formats được đọc theo batch.
- Không đổi rạp của phòng. Giữ format có suất tham chiếu ở mọi trạng thái. Chặn tắt rạp/phòng còn suất `on_sale/started`.
- Xóa rạp bị FK chặn nếu có tham chiếu. Xóa phòng chỉ khi chưa có suất; xóa ghế/format con cùng transaction. FK do booking/vé bổ sung vẫn chặn và rollback toàn bộ.
- Thay sơ đồ khóa hàng phòng, rồi đọc lại suất. Chỉ thay khi mọi suất còn draft hoặc chưa có suất. Phòng từng mở bán (kể cả completed) giữ ID ghế. PUT cấp ID mới; mảng rỗng hợp lệ. Capacity ghế đôi = 2, các loại khác = 1.
- B5 phải giữ cùng giao thức khóa: khóa phòng trước khi tạo/sửa/mở bán suất; giữ khóa chia sẻ rạp trước khi kiểm tra active. Nhờ đó không thể mở bán xen giữa kiểm tra và sửa sơ đồ/tắt tài nguyên.

## Kiểm tra

Từ gốc repo, chạy `npm.cmd test -w services/api`, `npm.cmd run test:db -w services/api` và `npm.cmd run openapi:check:b3 -w services/api`. Test DB tạo schema tạm riêng trong `cinema_test`, kiểm tra HTTP thật bằng Supertest, scope manager, rollback, FK, trạng thái lịch và cạnh tranh khóa phòng. Auth fixture kiểm tra phân quyền B3; chưa kiểm chứng JWT của TV1.

Sau khi sửa schema, chạy `npm.cmd run openapi:generate:b3 -w services/api` và commit đặc tả cùng thay đổi API. `buildCinemaOpenApi()` cung cấp fragment để TV3 tích hợp D1; chưa có Swagger UI chung.
