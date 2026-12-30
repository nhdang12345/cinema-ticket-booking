# A12 · Đối chiếu kiểm thử bảo mật

Bảng này đối chiếu [mục 3.1](../../REQUIREMENTS.md#31-bảo-mật) với các ca kiểm thử trong repo. Cột ghi chú nêu phạm vi của từng minh chứng và phân biệt test local với kiểm tra trên môi trường triển khai.

| Yêu cầu | Bằng chứng trong repo | Phạm vi kiểm chứng |
| --- | --- | --- |
| JWT | [Token](../../services/api/test/unit/tokens.unit.test.js), [middleware](../../services/api/test/unit/middlewares.unit.test.js), [HTTP Auth](../../services/api/test/integration/auth.integration.test.js) | Các ca A12 gọi `/me` sau khi thay issuer hoặc audience. [AuthContext](../../apps/web/src/features/auth/AuthContext.jsx) giữ access token trong `state` và `ref`. Đây là đối chiếu mã nguồn cho yêu cầu lưu trong bộ nhớ. |
| Refresh token | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [env](../../services/api/test/unit/env.unit.test.js) | Ca A12 kiểm tra header cookie có `Secure`, `HttpOnly`, `SameSite=Strict` và `Path` ở cấu hình tương ứng. Các ca cũ kiểm tra xoay vòng, hết hạn, tái sử dụng và thu hồi phiên. |
| Phân quyền và quyền sở hữu | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [phạm vi rạp](../../services/api/test/database/showtimes.test.js), [guard A10](../../apps/web/test/AuthSession.test.jsx), [trang A11](../../apps/web/test/A11UsersPage.test.jsx) | Ca A12 kiểm tra PATCH bị từ chối theo quyền và Origin, đồng thời xác nhận dữ liệu và refresh token của đích giữ nguyên. [Booking DB](../../services/api/test/database/bookings-manage.test.js) kiểm tra chủ đơn xem được chi tiết, người khác nhận 404 và vé của suất khác hoặc ngoài phạm vi rạp bị từ chối. |
| Injection và XSS | [Catalog](../../services/api/test/catalog.test.js), [tìm kiếm](../../services/api/test/database/search.test.js), [escape email](../../services/notification/test/email.test.js) | [Test SSR trang phim](../../apps/web/test/MovieDetailSsr.test.jsx) kiểm tra escape nội dung hiển thị, phần head và dữ liệu hydration. Test email kiểm tra escape tên người dùng và link. Phạm vi minh chứng là các luồng có test được dẫn. |
| CSRF và CORS | [Security middleware](../../services/api/test/security.test.js), [Auth integration](../../services/api/test/integration/auth.integration.test.js) | Đã có kiểm tra preflight, origin lạ, request refresh/logout thiếu Origin và PATCH quản trị thiếu hoặc sai Origin. |
| Giới hạn tài nguyên | [Security middleware](../../services/api/test/security.test.js), [Auth integration](../../services/api/test/integration/auth.integration.test.js), [statement timeout](../../services/api/test/database/statement-timeout.test.js), [giữ ghế](../../services/api/test/database/holds.test.js), [mailer](../../services/api/test/unit/auth-mailer.unit.test.js) | [Booking router](../../services/api/test/bookings-manage.test.js) kiểm tra tra cứu, hủy và soát vé đi qua đúng limiter bằng handler giả lập trả 429. Các test middleware dùng limiter thật để kiểm tra số lần gọi và mã 429. Auth integration có thêm ca giới hạn theo IP cho quên mật khẩu. |
| Bảo mật giữa các service | [Webhook Core](../../services/api/test/payment-webhook.test.js), [webhook Payment](../../services/payment/test/webhook.test.js), [service token](../../services/api/test/unit/service-token.unit.test.js), [email Notification](../../services/notification/test/email.test.js) | Webhook Core kiểm tra chữ ký trên raw body, thời điểm quá cũ hoặc quá xa trong tương lai và xung đột mã sự kiện. [Payment service auth](../../services/payment/test/service-auth.test.js) và test Notification kiểm tra API key, audience và scope của lời gọi liên service. |
| Dữ liệu trả về | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [Security middleware](../../services/api/test/security.test.js), [lỗi 500](../../services/api/test/unit/middlewares.unit.test.js), [CSP Swagger](../../services/api/test/openapi.test.js) | Ca A12 xác nhận `/me` có `Cache-Control: no-store`. [Booking DB](../../services/api/test/database/bookings-manage.test.js) kiểm tra tra cứu công khai chỉ trả email đã che, không trả họ tên, số điện thoại, email đầy đủ hoặc ID nội bộ. HTTPS/HSTS thuộc phạm vi kiểm chứng trên môi trường triển khai. Bảng này ghi nhận bằng chứng repo và test local. |
| Bí mật cấu hình và dependency | [Pino](../../services/api/src/app.js), [CI](../../.github/workflows/ci.yml) | Minh chứng tại thời điểm A12 gồm danh sách file tracked, rà bundle, `npm audit` và cấu hình che trường nhạy cảm của Pino. Kết quả bên dưới áp dụng cho lần chạy A12. Rà lịch sử Git và log triển khai là phạm vi kiểm chứng riêng. |

## Kết quả chạy tại máy trong đợt A12

- Toàn bộ Core API với coverage: 804 test pass trên PostgreSQL Docker. Line coverage 96,21%, branch coverage 92,76%.
- Auth và các suite bảo mật Core được chọn: 82 test pass trên PostgreSQL Docker, gồm các ca A12.
- Các suite PostgreSQL về statement timeout, suất chiếu, tìm kiếm và giữ ghế: 108 test pass.
- Frontend: 43 test pass, gồm route guard A10 và giao diện quản trị A11.
- Notification: 30 test pass và 2 test database bị skip. Payment: 32 test pass và 8 test database bị skip. Các suite này chạy với cấu hình mặc định của từng workspace.
- Playwright: 4 test của suite xác thực email pass trên Chromium desktop và mobile. Dùng bản build production, API và Notification cục bộ, một database PostgreSQL tạm và Mailpit. Ca đăng ký kiểm tra hồ sơ của chính tài khoản vừa tạo.
- `npm audit --audit-level=high`: không báo lỗ hổng tại thời điểm chạy.
- Rà 19 file JS, CSS và HTML trong bundle: không tìm thấy giá trị cấu hình cục bộ của `JWT_ACCESS_SECRET` và `PAYMENT_WEBHOOK_SECRET`. Hai biến dịch vụ còn lại không có giá trị phù hợp trong nguồn cấu hình được dùng để đối chiếu.
- ESLint, build production và kiểm tra giới hạn bundle đều pass.

## E2E luồng 2

[Suite xác thực email](../../e2e/email-verification.spec.js) kiểm tra đăng ký, nhận email qua Mailpit, xác thực, đăng nhập và mở hồ sơ để xác nhận đúng email cùng trạng thái đã xác thực. Cuối luồng, test mở **Lịch sử đặt vé**, bấm **Xem tất cả vé** và kiểm tra danh sách rỗng của tài khoản mới. [E2E luồng 3](../../e2e/flow3-customer-booking.spec.js) kiểm tra trường hợp đã đặt vé và thấy đơn trong danh sách.

Lần kiểm tra bổ sung trên Chromium desktop và mobile: 4/4 test của suite xác thực email pass với Core API, PostgreSQL test, Notification và Mailpit cục bộ.
