# Module Auth (`services/api/src/modules/auth`)

## Chức năng

Cung cấp xác thực người dùng bằng JWT Access Token (HS256, 15 phút) và Refresh Token xoay vòng lưu trong cookie `HttpOnly` (7 ngày, phát hiện dùng lại và thu hồi cả họ token).

## Endpoint (`/api/auth`)

| Method | Path | Mô tả | Bảo vệ |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Đăng ký tài khoản `customer` + gửi email xác thực | `validate`, `noStore` |
| POST | `/api/auth/verify-email` | Xác thực email từ token (`#token=`) | `validate`, `noStore` |
| POST | `/api/auth/resend-verification` | Gửi lại email xác thực (chạy nền, cooldown 60s) | `resendLimiter`, `validate`, `noStore` |
| POST | `/api/auth/login` | Đăng nhập, cấp access token + cookie refresh | `loginLimiter`, `validate`, `noStore` |
| POST | `/api/auth/refresh` | Xoay vòng refresh token, cấp access token mới | `requireAllowedOrigin`, `noStore` |
| POST | `/api/auth/logout` | Đăng xuất idempotent (204), thu hồi họ token | `requireAllowedOrigin`, `noStore` |
| GET | `/api/auth/me` | Lấy thông tin người dùng hiện tại | `authenticate`, `noStore` |

## Bảng dữ liệu

- `users`: `id` (UUID), `email` (duy nhất không phân biệt hoa thường), `password_hash`, `full_name`, `phone`, `role` (`customer`, `staff`, `manager`, `admin`), `cinema_id` (bắt buộc với `staff`/`manager`), `email_verified_at`, `locked_at`, `created_at`, `updated_at`.
- `refresh_tokens`: `id` (UUID), `user_id` (FK → `users.id` cascade), `family_id`, `token_hash` (SHA-256 duy nhất), `expires_at`, `used_at`, `revoked_at`, `replaced_by_id`, `created_at`.
- `email_verifications`: `id` (UUID), `user_id` (FK → `users.id` cascade), `token_hash` (SHA-256 duy nhất), `expires_at`, `used_at`, `revoked_at`, `created_at`.

## Cách test

```bash
# Chạy toàn bộ unit test (không cần CSDL)
npm test -w services/api

# Chạy cả test tích hợp (cần PostgreSQL test)
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/cinema_test npm test -w services/api
```

## Gửi email xác thực qua Notification

Đăng ký và gửi lại email gọi `POST /api/internal/notifications/email` với mẫu `verify_email`. Core dùng ID của bản ghi xác thực trong `Idempotency-Key`. Trường `emailSent` báo Notification đã nhận yêu cầu gửi. Worker của Notification chuyển thư sang SMTP sau đó.

Đặt cùng `NOTIFICATION_API_KEY` cho Core và Notification. Chạy `npm run keys:service`, đặt `SERVICE_AUTH_PRIVATE_KEY` cho Core và `SERVICE_AUTH_PUBLIC_KEY` cho Notification. Thiếu một trong các khóa này, email xác thực sẽ không được gửi. Khi chạy Core ngoài Docker, đặt `NOTIFICATION_SERVICE_URL` đến origin của Notification. Compose dùng `http://notification:4002`. Đặt `WEB_BASE_URL` theo origin frontend, ví dụ `http://localhost:8080` khi chạy web bằng Compose.
