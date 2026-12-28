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

B3–B7 và cấu hình proxy `/api` đã merge vào `develop`. Các route quản trị dùng JWT của TV1. Swagger UI dùng chung ở `/api/docs/`. [PR D1 #29](https://github.com/nhdang12345/cinema-ticket-booking/pull/29)

## Cách đọc và trạng thái

Đọc `database.md` để hiểu dữ liệu và ràng buộc; `api.md` để biết request/response, query, quyền và điểm phối hợp; `runbook.md` để chạy hệ thống và kiểm tra. Khi tích hợp B3–B6, đọc thêm README module và OpenAPI ở trên; filter B6 nằm trong fragment B4/B5.

- **Đề xuất:** hợp đồng hoặc thiết kế để trao đổi, chưa có triển khai tương ứng; không mặc định endpoint gọi được hoặc hàm import được.
- **Đã triển khai:** có code trong nhánh đang đọc; vẫn phải xem điều kiện chạy và kết quả kiểm tra. Trạng thái này không khẳng định đã merge, deploy hoặc được các thành viên liên quan xác nhận.
- **Chờ tích hợp:** phần đã chuẩn bị còn phụ thuộc vào thành viên/task khác. Có thể đồng thời là **đã triển khai** ở phía cung cấp.

| Phần | Trạng thái B3–B7 | Phụ trách và bước tiếp theo |
| --- | --- | --- |
| C2, B1–B2: thiết kế, migration và seed catalog | Đã triển khai phần catalog; ERD ngoài catalog là đề xuất | TV2 duy trì catalog; TV1/TV3 xác nhận và triển khai bảng thuộc phần mình |
| B3: rạp, phòng và sơ đồ ghế tĩnh | Đã merge, API quản trị dùng JWT | TV2 cung cấp module, TV1 cung cấp A6 |
| B4: thể loại, phim, bảng giá, combo và hàm tính giá | Đã merge, API quản trị dùng JWT | TV2 cung cấp helper combo và tính tiền cho D6 |
| B5: lập lịch, mở bán, chuyển trạng thái, chi tiết/sơ đồ public | Đã merge, D5 gọi helper kiểm tra suất | TV2 cung cấp API và `getBookableShowtime` |
| B6: danh sách public và lọc phim/suất nâng cao | Đã merge, frontend B8 sử dụng | TV2 cung cấp API và schema bộ lọc |
| B7: đo truy vấn, index, N+1 và timeout | Đã merge, có số đo trên hai quy mô | TV2 cung cấp [báo cáo và cách chạy lại](performance.md) |
| OpenAPI B3/B4/B5 | Đã ghép fragment vào Swagger chung | TV2 cung cấp schema/fragment, TV3 tích hợp D1 |
| Booking, trạng thái ghế và báo cáo dùng dữ liệu TV2 | D5 giữ ghế đã merge, D6–D7 đang tích hợp | TV3 phụ trách booking, TV4 phụ trách báo cáo |
| B8: trang chủ, tìm kiếm và lịch chiếu khách hàng | Có trang chủ, tìm kiếm/lọc phim, lịch chung theo rạp/ngày và bộ chọn suất riêng theo phim | TV2 cung cấp [catalog](../../apps/web/src/features/catalog/README.md) và `/movies/:id/book`. Route đích `/booking/:showtimeId` thuộc D8 của TV3 |
| B9: chi tiết phim SSR | SSR khi mở trực tiếp trang chi tiết, có số đo CSR và SSR trên bản build local | TV2 cung cấp [kết quả và cách tái lập phép đo](b9-ssr.md) |
| B10: frontend quản trị TV2 | Chờ triển khai màn hình | TV2 dùng khung frontend TV4 và route guard của TV1 |

Chi tiết người cung cấp, người tích hợp và điều kiện sẵn sàng nằm trong [mục Phối hợp](api.md#phối-hợp). Cập nhật các trạng thái này khi triển khai hoặc tích hợp xong task; kiểm tra lại code ở nhánh đang làm trước khi sử dụng.

## Các mốc TV2

| Mốc | Đầu ra |
| --- | --- |
| M0 · C2 | ERD, schema và hợp đồng API đề xuất |
| M1 · B1–B2 | Migration catalog, seed demo, kiểm thử PostgreSQL |
| M2 · B3–B4 | CRUD rạp, phòng, ghế, phim, thể loại, giá và combo |
| M3 · B5–B6 | Lập lịch, chống trùng, mở bán, chuyển trạng thái, tìm kiếm và phân trang |
| M4 · B7/B11 | Đo truy vấn, hoàn thiện test và E2E luồng 1/5 |
| B8 | Trang khách hàng đã có trong nhánh B8: trang chủ, tìm kiếm/lọc phim và lịch chiếu; chờ review/merge |
| B9–B10 | Trang chia sẻ phim SSR và admin, thực hiện tiếp sau B8 |

Backend dùng Node.js, Express, Knex/PostgreSQL và Zod. Mỗi module tách router, controller, service và truy cập dữ liệu theo nhu cầu. TV2 cung cấp schema cho generator OpenAPI của TV3. Frontend dùng API client và TanStack Query hiện có.

Phạm vi demo dùng tìm chuỗi con, giá cố định, URL ảnh và polling ghế của TV3. Các phần mở rộng như WebSocket, upload ảnh, tìm kiếm riêng và khuyến mãi nằm ngoài phạm vi này.

Mỗi endpoint chính cần test thành công và thất bại. B5 kiểm tra cạnh tranh khi lập lịch và quyền theo rạp. B7 báo cáo số đo truy vấn. Coverage toàn service lõi tối thiểu 60% theo đề bài.
