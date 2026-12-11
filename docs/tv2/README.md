# TV2 · Danh mục và suất chiếu

- [Thiết kế CSDL](database.md)
- [Hợp đồng API](api.md) và [JSON mẫu](api-examples.json)
- [Chạy migration, seed và test](runbook.md)
- [Đo truy vấn và kiểm chứng hiệu năng B7](performance.md)
- [Module rạp/phòng](../../services/api/src/modules/cinemas/README.md) · [OpenAPI B3](openapi-b3.json)
- [Module catalog](../../services/api/src/modules/catalog/README.md) · [OpenAPI B4](openapi-b4.json)
- [Module suất chiếu](../../services/api/src/modules/showtimes/README.md) · [OpenAPI B5](openapi-b5.json)

TV2 phụ trách catalog và suất chiếu trong `services/api`, sau đó làm frontend khách hàng, admin và SSR (B8–B10). TV1 phụ trách auth và phạm vi rạp. TV3 phụ trách giữ ghế, booking, thanh toán, thông báo và OpenAPI chung. TV4 phụ trách khung frontend, báo cáo và triển khai. [Yêu cầu đồ án](../../REQUIREMENTS.md) · [Phân công](../../scripts/tasks.tsv)

## Base URL và tích hợp

API nghiệp vụ B3–B6 dùng base `/api`. Đặt `VITE_API_URL=/api` trong `.env` ở gốc repo; frontend tiếp tục gọi `api.get('/movies')`, tạo request `/api/movies` trên cùng origin với web. Vite, nginx trong Docker và Vercel chuyển tiếp `/api/*` sang service lõi. Sau khi đổi `.env`, khởi động lại Vite. [Cấu hình và kiểm tra proxy](runbook.md#base-url-và-proxy-frontend)

Các bảng endpoint TV2 ghi path tương đối với base `/api`; khi gọi trực tiếp service, dùng URL như `http://localhost:4000/api/movies`. Health check giữ `/health` và `/health/ready` ngoài base này.

B3–B6 và cấu hình prefix/proxy đã merge vào `develop`. Auth thật, caller booking và Swagger UI chung vẫn chờ tích hợp. Fragment OpenAPI trên `develop` còn `servers.url: "/"`; phần sửa thành `/api` và Swagger UI nằm trong [PR D1 #29](https://github.com/nhdang12345/cinema-ticket-booking/pull/29), chưa merge. Proxy không tự khôi phục phiên đăng nhập khi F5; phần refresh token thuộc TV1.

## Cách đọc và trạng thái

Đọc `database.md` để hiểu dữ liệu và ràng buộc; `api.md` để biết request/response, query, quyền và điểm phối hợp; `runbook.md` để chạy hệ thống và kiểm tra. Khi tích hợp B3–B6, đọc thêm README module và OpenAPI ở trên; filter B6 nằm trong fragment B4/B5.

- **Đề xuất:** hợp đồng hoặc thiết kế để trao đổi, chưa có triển khai tương ứng; không mặc định endpoint gọi được hoặc hàm import được.
- **Đã triển khai:** có code trong nhánh đang đọc; vẫn phải xem điều kiện chạy và kết quả kiểm tra. Trạng thái này không khẳng định đã merge, deploy hoặc được các thành viên liên quan xác nhận.
- **Chờ tích hợp:** phần đã chuẩn bị còn phụ thuộc vào thành viên/task khác. Có thể đồng thời là **đã triển khai** ở phía cung cấp.

| Phần | Trạng thái B3–B7 | Phụ trách và bước tiếp theo |
| --- | --- | --- |
| C2, B1–B2: thiết kế, migration và seed catalog | Đã triển khai phần catalog; ERD ngoài catalog là đề xuất | TV2 duy trì catalog; TV1/TV3 xác nhận và triển khai bảng thuộc phần mình |
| B3: rạp, phòng và sơ đồ ghế tĩnh | Đã triển khai; quản trị chờ tích hợp auth | TV2 cung cấp module; TV1 tích hợp A6 trước router |
| B4: thể loại, phim, bảng giá, combo và hàm tính giá | Đã triển khai; quản trị chờ auth, helper combo/tính tiền chờ caller booking | TV2 cung cấp module; TV1 tích hợp A6, TV3 tích hợp D5/D6 |
| B5: lập lịch, mở bán, chuyển trạng thái, chi tiết/sơ đồ public | Đã triển khai router/service/job và helper kiểm tra suất; quản trị chờ auth | TV2 cung cấp; TV1 tích hợp A6, TV3 review/tích hợp helper |
| B6: danh sách public và lọc phim/suất nâng cao | Đã triển khai và merge vào develop; cần chạy kiểm chứng trên môi trường hiện tại | TV2 cung cấp; B8–B10 dùng sau, TV3 tích hợp fragment OpenAPI B4/B5 cập nhật |
| B7: đo truy vấn, index, N+1 và timeout | Đã triển khai và kiểm chứng local trong nhánh B7; có số đo/plan ở hai quy mô, giữ index hiện có | TV2 cung cấp [báo cáo và cách chạy lại](performance.md); chờ review/merge, B11 dùng kết quả để bổ sung kiểm thử |
| OpenAPI B3/B4/B5 | Đã có schema và lệnh sinh/kiểm tra; chờ tích hợp tài liệu chung | TV2 cung cấp schema/fragment; TV3 tích hợp D1 và Swagger UI |
| Booking, trạng thái ghế và báo cáo dùng dữ liệu TV2 | Đã có helper combo/tính tiền B4 và kiểm tra suất B5; trạng thái giữ/đặt ghế chờ TV3 | TV2 cung cấp dữ liệu/hàm theo hợp đồng; TV3 phụ trách D5–D7, TV4 phụ trách E4–E5 |
| B8–B10: frontend và SSR TV2 | Đề xuất; chưa có các màn hình tương ứng | TV2 triển khai trên khung frontend TV4 |

Chi tiết người cung cấp, người tích hợp và điều kiện sẵn sàng nằm trong [mục Phối hợp](api.md#phối-hợp). Cập nhật các trạng thái này khi triển khai hoặc tích hợp xong task; kiểm tra lại code ở nhánh đang làm trước khi sử dụng.

## Các mốc TV2

| Mốc | Đầu ra |
| --- | --- |
| M0 · C2 | ERD, schema và hợp đồng API đề xuất |
| M1 · B1–B2 | Migration catalog, seed demo, kiểm thử PostgreSQL |
| M2 · B3–B4 | CRUD rạp, phòng, ghế, phim, thể loại, giá và combo |
| M3 · B5–B6 | Lập lịch, chống trùng, mở bán, chuyển trạng thái, tìm kiếm và phân trang |
| M4 · B7/B11 | Đo truy vấn, hoàn thiện test và E2E luồng 1/5 |
| B8–B10 | Trang khách hàng, admin và chia sẻ phim SSR, thực hiện sau backend |

Backend dùng Node.js, Express, Knex/PostgreSQL và Zod. Mỗi module tách router, controller, service và truy cập dữ liệu theo nhu cầu. TV2 cung cấp schema cho generator OpenAPI của TV3. Frontend dùng API client và TanStack Query hiện có.

Phạm vi demo dùng tìm chuỗi con, giá cố định, URL ảnh và polling ghế của TV3. Các phần mở rộng như WebSocket, upload ảnh, tìm kiếm riêng và khuyến mãi nằm ngoài phạm vi này.

Mỗi endpoint chính cần test thành công và thất bại. B5 kiểm tra cạnh tranh khi lập lịch và quyền theo rạp. B7 báo cáo số đo truy vấn. Coverage toàn service lõi tối thiểu 60% theo đề bài.
