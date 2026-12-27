# A12 · Đối chiếu kiểm thử bảo mật

Bảng này đối chiếu [mục 3.1](../../REQUIREMENTS.md#31-bảo-mật) với các ca kiểm thử trong repo. Cột còn thiếu ghi các điều kiện chưa có kết quả kiểm thử cụ thể trong đợt A12.

| Yêu cầu | Bằng chứng trong repo | Còn thiếu hoặc cần đối chiếu |
| --- | --- | --- |
| JWT | [Token](../../services/api/test/unit/tokens.unit.test.js), [middleware](../../services/api/test/unit/middlewares.unit.test.js), [HTTP Auth](../../services/api/test/integration/auth.integration.test.js) | Các ca A12 đi qua `/me` với cùng tài khoản và thay riêng issuer hoặc audience. Đối chiếu việc chỉ giữ token trong bộ nhớ với [AuthContext](../../apps/web/src/features/auth/AuthContext.jsx). |
| Refresh token | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [env](../../services/api/test/unit/env.unit.test.js) | Ca A12 kiểm tra header cookie có `Secure`, `HttpOnly`, `SameSite=Strict` và `Path` ở cấu hình tương ứng. Các ca cũ kiểm tra xoay vòng, hết hạn, tái sử dụng và thu hồi phiên. |
| Phân quyền và quyền sở hữu | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [phạm vi rạp](../../services/api/test/database/showtimes.test.js), [guard A10](../../apps/web/test/A10AuthSession.test.jsx), [trang A11](../../apps/web/test/A11UsersPage.test.jsx) | Ca A12 kiểm tra PATCH bị từ chối theo quyền và Origin, đồng thời xác nhận dữ liệu và refresh token của đích vẫn giữ nguyên. Quyền sở hữu đặt chỗ và vé cần đối chiếu sau khi module booking tương ứng vào develop. |
| Injection và XSS | [Catalog](../../services/api/test/catalog.test.js), [tìm kiếm](../../services/api/test/database/search.test.js), [escape email](../../services/notification/test/email.test.js) | Rà các màn hình và trang SSR hiển thị nội dung do người dùng nhập khi các phần đó được tích hợp. |
| CSRF và CORS | [Security middleware](../../services/api/test/security.test.js), [Auth integration](../../services/api/test/integration/auth.integration.test.js) | Đã có kiểm tra preflight, origin lạ, request refresh/logout thiếu Origin và PATCH quản trị thiếu hoặc sai Origin. |
| Giới hạn tài nguyên | [Security middleware](../../services/api/test/security.test.js), [Auth integration](../../services/api/test/integration/auth.integration.test.js), [statement timeout](../../services/api/test/database/statement-timeout.test.js), [giữ ghế](../../services/api/test/database/holds.test.js), [mailer](../../services/api/test/unit/auth-mailer.unit.test.js) | Đối chiếu hạn mức cho tra cứu và soát vé khi các endpoint này được tích hợp. |
| Bảo mật giữa các service | [Webhook Core](../../services/api/test/payment-webhook.test.js), [webhook Payment](../../services/payment/test/webhook.test.js), [service token](../../services/api/test/unit/service-token.unit.test.js), [email Notification](../../services/notification/test/email.test.js) | Đối chiếu đầy đủ các ca từ chối tại bên nhận theo API key, thời điểm, mã sự kiện, audience và scope. |
| Dữ liệu trả về | [Auth integration](../../services/api/test/integration/auth.integration.test.js), [Security middleware](../../services/api/test/security.test.js), [lỗi 500](../../services/api/test/unit/middlewares.unit.test.js), [CSP Swagger](../../services/api/test/openapi.test.js) | Ca A12 xác nhận `/me` có `Cache-Control: no-store`. Cần kiểm tra HTTPS/HSTS ở môi trường triển khai và kiểm tra dữ liệu tra cứu khi API tương ứng được tích hợp. |
| Bí mật cấu hình và dependency | [Pino](../../services/api/src/app.js), [CI](../../.github/workflows/ci.yml) | Đã kiểm tra danh sách file tracked hiện tại. Kết quả chỉ có `.env.example` trong nhóm file cấu hình theo mẫu rà soát. Kết quả rà bundle và dependency nằm bên dưới. Lịch sử Git và log thực tế còn cần rà riêng. |

## Kết quả chạy tại máy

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

[Suite xác thực email](../../e2e/email-verification.spec.js) kiểm tra đăng ký, nhận email qua Mailpit, xác thực, đăng nhập và mở hồ sơ để xác nhận đúng email cùng trạng thái đã xác thực. Bước xem lịch sử đặt vé trong [luồng 2](../../REQUIREMENTS.md#22-luồng-nghiệp-vụ-chính) vẫn chờ API và route lịch sử trên develop.
