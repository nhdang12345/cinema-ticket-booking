# TV2 · Danh mục và suất chiếu

- [Thiết kế CSDL](database.md)
- [Hợp đồng API](api.md) và [JSON mẫu](api-examples.json)
- [Chạy migration, seed và test](runbook.md)
- [Đo truy vấn và kiểm chứng hiệu năng B7](performance.md)
- [Catalog khách hàng B8](../../apps/web/src/features/catalog/README.md) · [Đo CSR và SSR B9](b9-ssr.md)
- [Quản trị catalog B10](../../apps/web/src/features/admin-catalog/README.md) · [Kiểm thử E2E](../../e2e/README.md)
- [Module rạp/phòng](../../services/api/src/modules/cinemas/README.md) · [OpenAPI B3](openapi-b3.json)
- [Module catalog](../../services/api/src/modules/catalog/README.md) · [OpenAPI B4](openapi-b4.json)
- [Module suất chiếu](../../services/api/src/modules/showtimes/README.md) · [OpenAPI B5](openapi-b5.json)

TV2 phụ trách catalog và suất chiếu trong `services/api`, sau đó làm frontend khách hàng, admin và SSR (B8–B10). TV1 phụ trách auth và phạm vi rạp. TV3 phụ trách giữ ghế, booking, thanh toán, thông báo và OpenAPI chung. TV4 phụ trách khung frontend, báo cáo và triển khai. [Yêu cầu đồ án](../../REQUIREMENTS.md) · [Phân công](../../scripts/tasks.tsv)

## Base URL và tích hợp

API nghiệp vụ B3–B6 dùng base `/api`. Đặt `VITE_API_URL=/api` trong `.env` ở gốc repo; frontend tiếp tục gọi `api.get('/movies')`, tạo request `/api/movies` trên cùng origin với web. Vite, nginx trong Docker và Vercel chuyển tiếp `/api/*` sang service lõi. Sau khi đổi `.env`, khởi động lại Vite. [Cấu hình và kiểm tra proxy](runbook.md#base-url-và-proxy-frontend)

Các bảng endpoint TV2 ghi path tương đối với base `/api`; khi gọi trực tiếp service, dùng URL như `http://localhost:4000/api/movies`. Health check giữ `/health` và `/health/ready` ngoài base này.

Các route quản trị dùng JWT của TV1. Swagger UI tại `/api/docs/` đọc đặc tả hợp nhất ở `/api/openapi.json`. [Hợp đồng và phối hợp](api.md#phối-hợp)

## Trạng thái tích hợp

| Phần | Tích hợp hiện hành |
| --- | --- |
| C2, B1–B2 | ERD theo migration của cả ba CSDL; seed catalog với cấu hình demo và trình seed cho luồng đặt vé. |
| B3–B4 | Rạp, phòng, sơ đồ, phim, thể loại, giá và combo dùng auth TV1; booking TV3 dùng helper combo và tính giá. |
| B5–B6 | Lập lịch, mở bán, chuyển trạng thái, lọc và phân trang. D5 và D6 gọi helper kiểm tra suất; B8 dùng API tìm kiếm. |
| B7 | Đo truy vấn, index, N+1 và timeout trên hai quy mô dữ liệu. [Số liệu và cách tái lập](performance.md) |
| B8 | Trang chủ, tìm kiếm/lọc phim, lịch chiếu theo rạp/ngày và `/movies/:id/book` chuyển sang `/booking/:showtimeId` của TV3. |
| B9 | SSR khi mở trực tiếp trang chi tiết phim. [Đối chiếu CSR và SSR](b9-ssr.md) |
| B10 | Bốn trang admin quản trị rạp/phòng, phim, giá/combo và suất chiếu theo quyền của TV1 và khung giao diện TV4. |
| B11 | Test catalog và suất chiếu ở Core, test catalog và admin ở frontend. E2E luồng 1 đi từ tạo rạp đến lưu suất chiếu nháp. E2E luồng 5 kiểm tra từ lập lịch, mở bán tới soát vé và kết thúc suất. [PR luồng 5](https://github.com/nhdang12345/cinema-ticket-booking/pull/85) |

Đối chiếu trạng thái merge và triển khai theo commit hoặc bản đang chạy. Xem [runbook](runbook.md) để chạy lại kiểm thử và [hợp đồng API](api.md) để kiểm tra quyền, request và response.
