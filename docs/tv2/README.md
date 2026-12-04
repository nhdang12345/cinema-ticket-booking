# TV2 · Danh mục và suất chiếu

- [Thiết kế CSDL](database.md)
- [Hợp đồng API](api.md) và [JSON mẫu](api-examples.json)
- [Chạy migration, seed và test](runbook.md)

TV2 phụ trách catalog và suất chiếu trong `services/api`, sau đó làm frontend khách hàng, admin và SSR (B8–B10). TV1 phụ trách auth và phạm vi rạp. TV3 phụ trách giữ ghế, booking, thanh toán, thông báo và OpenAPI chung. TV4 phụ trách khung frontend, báo cáo và triển khai. [Yêu cầu đồ án](../../REQUIREMENTS.md) · [Phân công](../../TASKS.md) · [Danh sách task](../../scripts/tasks.tsv)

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
