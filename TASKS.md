TV1 – Đăng nhập & bảo mật

Đăng ký, xác thực email, đăng nhập, đăng xuất, đổi mật khẩu
JWT, refresh token, phân quyền theo vai trò, giới hạn quản lý chỉ thao tác trên rạp mình
Middleware bảo mật: helmet, CORS, rate limit, chống CSRF
Giao diện: đăng nhập, đăng ký, hồ sơ, admin quản lý người dùng
Test toàn bộ bảng bảo mật mục 3.1; review PR cho cả nhóm

TV2 – Rạp, phim & suất chiếu

Thiết kế CSDL (ERD, migration, dữ liệu mẫu)
Quản lý cụm rạp, phòng chiếu, sơ đồ ghế, phim, bảng giá, combo
Lập suất chiếu và trạng thái suất (nháp → mở bán → bắt đầu → kết thúc)
Tìm kiếm, lọc, phân trang; tối ưu truy vấn (index, EXPLAIN ANALYZE)
Giao diện: trang chủ, tìm phim, lịch chiếu, chi tiết phim (SSR), các trang admin quản lý rạp/phim/suất

TV3 – Đặt vé & thanh toán

Giữ ghế tạm, chống 2 người đặt trùng một ghế
Đặt vé (cả khách vãng lai), tra cứu, hủy vé, soát vé
Service thanh toán giả lập (webhook ký HMAC)
Service thông báo (gửi email, vé QR)
Tài liệu OpenAPI/Swagger
Giao diện: chọn ghế, chọn combo, thanh toán, nhận vé, tra cứu vé, trang soát vé

TV4 – Khung frontend & triển khai

Dựng khung SPA: router, TanStack Query, layout, component dùng chung
Responsive, trợ năng (WCAG), tối ưu tốc độ tải (Lighthouse)
Thống kê, báo cáo, dashboard biểu đồ
Docker Compose, CI (GitHub Actions), deploy lên Vercel/Render
Logging, health check; thiết lập Playwright

MY TASK: TASK 2.
