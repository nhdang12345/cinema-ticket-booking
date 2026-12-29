# Quản trị rạp, phim, giá và suất chiếu

| Trang | Vai trò | Thao tác | API tương đối với `/api` |
| --- | --- | --- | --- |
| `/admin/cinemas` | `admin`, `manager` | Admin quản lý cụm rạp, phòng, định dạng và sơ đồ ghế. Manager xem phòng của rạp được gán. | `/admin/cinemas`, `/admin/rooms`, `/admin/rooms/:id/seat-map`. Với manager, tên và địa chỉ rạp lấy từ `/cinemas/:id`. |
| `/admin/movies` | `admin` | Quản lý phim, ảnh bìa, nội dung, thời lượng, ngày khởi chiếu và thể loại. | `/admin/movies`, `/admin/genres` |
| `/admin/pricing` | `admin` | Quản lý giá theo rạp, định dạng, loại ghế và combo. | `/admin/price-rules`, `/admin/combos` |
| `/admin/showtimes` | `admin`, `manager` | Lọc lịch, tạo/sửa/xóa suất nháp và mở bán. Manager thao tác tại rạp được gán. | `/admin/showtimes`, `/admin/showtimes/:id/status`; dùng `/movies` để lấy phim cho manager. |

Quyền vào trang được đặt trong [router](../../router.jsx). API lõi xác minh JWT, kiểm tra vai trò và phạm vi rạp khi đọc hoặc ghi. Xem [hợp đồng API TV2](../../../../../docs/tv2/api.md#route-quản-trị).

## Thành phần và dữ liệu

- `ResourceTable.jsx` dựng danh sách, sắp xếp, phân trang, bộ lọc và các thao tác thêm/sửa/xóa. Query string giữ bộ lọc, trang và sort; `section` chọn nhóm như phòng, thể loại hoặc combo.
- `ResourceEditor.jsx` dùng sheet, React Hook Form và Zod cho biểu mẫu dùng chung. `fields.js` đưa ra tập định dạng, loại ghế và các phần kiểm chứng dùng lại.
- `SeatMapEditor.jsx` tạo lưới hoặc chỉnh từng ghế, kiểm tra nhãn/vị trí trùng và lưu toàn bộ sơ đồ qua `PUT`. Hàng/cột hiển thị từ 1 đến 50, API nhận chỉ số từ 0 đến 49; tối đa 500 đơn vị ghế.
- `queries.js` dùng TanStack Query, tách cache admin theo người dùng, vai trò và rạp. Ghi thành công làm mới dữ liệu quản trị và các nhóm cache công khai liên quan, ví dụ `movies` và `showtimes` khi mở bán.

## Quy tắc nghiệp vụ

Tạo cụm rạp và phòng trước khi dựng sơ đồ. Phòng chỉ được thay sơ đồ khi chưa có suất từng mở bán. Suất mới phải dùng phim, rạp và phòng đang hoạt động, với định dạng phòng hỗ trợ. Backend chặn trùng phòng và tính cả 15 phút dọn phòng sau giờ kết thúc.

Mở bán yêu cầu giờ tương lai, sơ đồ có ghế và giá đang hoạt động cho từng loại ghế trong phòng. Backend chốt giá cùng lúc chuyển từ `draft` sang `on_sale`. Job backend xử lý bắt đầu và kết thúc theo lịch.

## Kiểm thử

- `npm.cmd test -w apps/web` chạy test component và trang quản trị.
- Chạy [luồng E2E thiết lập hệ thống](../../../../../e2e/README.md) trên Docker Compose với `cinema_test`.
