# Hợp đồng Xác thực & Phân quyền (`auth-contract`)

Tài liệu này mô tả cách các module khác (TV2, TV3, TV4) sử dụng middleware xác thực/phân quyền của TV1 và cách Frontend tích hợp luồng token.

## 1. Các middleware bảo vệ route

Import từ `services/api/src/middlewares/auth.js`:

### `createAuthenticate(config)`
- Đọc `Authorization: Bearer <accessToken>`.
- Kiểm chứng JWT bằng thuật toán **chỉ `HS256`**, kiểm tra `iss`, `aud`, `exp`.
- Nếu hợp lệ, gán vào `req.auth` (đồng thời giữ `req.user` cho tương thích):
  ```js
  req.auth = {
    userId: string,   // UUID người dùng (sub)
    role: 'customer' | 'staff' | 'manager' | 'admin',
    cinemaId: string | null,
  };
  ```
- Nếu thiếu hoặc không hợp lệ → `401 UNAUTHORIZED`.

### `authorize(...roles)`
- Kiểm tra `req.auth.role` có nằm trong danh sách `roles` cho phép không.
- Nếu không → `403 FORBIDDEN`.

### `scopeToCinema`
- Đặt sau `createAuthenticate(config)` và `authorize(...)` trên các route quản trị theo cụm rạp.
- Quy tắc gán `req.cinemaScope`:
  - `admin`: `req.cinemaScope = null` (được xem/thao tác tất cả cụm rạp).
  - `manager`, `staff`: `req.cinemaScope = req.auth.cinemaId` (nếu `cinemaId` rỗng → `403 FORBIDDEN`).
  - Vai trò khác (`customer`, v.v.): `403 FORBIDDEN`.

## 2. Quy tắc lọc `req.cinemaScope` & chống IDOR (trả 404)

- Mọi truy vấn dữ liệu thuộc một cụm rạp (suất chiếu, phòng chiếu, đơn đặt vé, soát vé, báo cáo...) **bắt buộc** lọc theo `req.cinemaScope` ở tầng repository/service khi `req.cinemaScope !== null`:
  ```js
  if (req.cinemaScope !== null) {
    query.where('cinema_id', req.cinemaScope);
  }
  ```
- Khi người dùng truy cập một tài nguyên cụ thể theo `:id` (ví dụ `GET /api/bookings/:id` hoặc `PATCH /api/showtimes/:id`) nhưng tài nguyên đó thuộc về **người dùng khác** hoặc **cụm rạp khác** ngoài phạm vi `req.cinemaScope`:
  - **Trả về `404 NOT_FOUND`** (không trả `403`) để tránh lộ sự tồn tại của tài nguyên (chống IDOR).

## 3. Cách Frontend giữ token & refresh an toàn

- **Access token (15 phút):** chỉ giữ trong bộ nhớ JS (React state/context), **tuyệt đối không** lưu vào `localStorage` hay `sessionStorage`.
- **Refresh token (7 ngày):** lưu trong cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/auth`, frontend không đọc trực tiếp.
- Mọi request tới `/api/auth/refresh` và `/api/auth/logout` phải gửi kèm `credentials: 'include'` (trình duyệt tự đính kèm header `Origin`).
- **Single-flight refresh (chỉ 1 lời gọi tại một thời điểm):** vì refresh token xoay vòng mỗi lần dùng và dùng lại token cũ sẽ thu hồi cả họ token, interceptor `401` ở frontend phải dùng chung một promise `refreshPromise` đang chạy (lock/mutex):
  ```js
  let refreshPromise = null;

  async function refreshAccessToken() {
    if (!refreshPromise) {
      refreshPromise = fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      }).finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  }
  ```

### Giới hạn thu hồi access token sau khi khóa tài khoản hoặc đổi quyền

Khi admin khóa tài khoản hoặc thay đổi vai trò hay cụm rạp của người dùng, API thu hồi các refresh token của tài khoản đó. Lần gọi tiếp theo tới `POST /api/auth/refresh` bằng refresh token đã bị thu hồi sẽ trả `401`, nên phiên cũ không thể lấy access token mới.

Access token đã cấp có `role`, `cinemaId` và thời điểm hết hạn `exp` được ghi lúc ký. `createAuthenticate()` kiểm tra JWT và lấy thông tin từ token để gán `req.auth`. Với các route chỉ dựa vào JWT và `req.auth`, access token cũ vẫn có thể được chấp nhận với quyền hoặc phạm vi rạp cũ trong phần thời gian còn lại trước `exp`. Các route có bước kiểm tra trạng thái tài khoản trong database có thể từ chối sớm hơn. Ví dụ, `GET /api/auth/me` trả `401` nếu tài khoản đã bị khóa.

Thời hạn mặc định của access token là **900 giây (15 phút) kể từ lúc cấp**, theo `JWT_ACCESS_TTL_SECONDS`. Ví dụ, nếu JWT được cấp lúc **10:00** và admin đổi quyền lúc **10:10**, JWT đó có thể còn được chấp nhận đến **10:15** trên route chỉ kiểm tra JWT. Phiên cũ lúc này chỉ còn tối đa **5 phút** sử dụng access token đã cấp.

## 4. Cookie và Proxy khi deploy

- Trong `services/api/src/app.js`, `app.set('trust proxy', config.TRUST_PROXY)` được bật (mặc định `1`; production trên Render đặt `4` vì request đi qua Vercel, Cloudflare, load balancer và proxy trong container của Render) để `express-rate-limit` và `pino-http` lấy đúng IP thật qua `X-Forwarded-For`.
- Khi deploy HTTPS (production):
  - `COOKIE_SECURE=true` (mặc định tự bật khi `NODE_ENV=production`).
  - Nếu SPA và API khác domain (cross-site), cân nhắc proxy `/api/*` qua cùng domain ở Vercel/Nginx để giữ `SameSite=Strict` hoạt động ổn định.

## 5. Gửi email xác thực qua Notification D2

- API gọi `POST /api/internal/notifications/email` với JSON `{ template: 'verify_email', recipient, data: { fullName, verificationUrl } }`.
- Hai service dùng cùng `NOTIFICATION_API_KEY`. API gửi khóa trong header `X-Service-Api-Key` và gửi `Idempotency-Key: verify-email:<verificationId>`, trong đó `verificationId` là ID của bản ghi xác thực.
- API đăng ký trả `emailSent: true` khi D2 trả `202` với `data.status` là `queued` hoặc `sent`. Khi D2 tiếp nhận vào hàng đợi, worker xử lý việc chuyển thư sang SMTP.
- Production cần khai báo `WEB_BASE_URL` là origin của frontend và `NOTIFICATION_SERVICE_URL` là origin của Notification Service.

## 6. Quên và đặt lại mật khẩu

- Web gửi email qua `POST /api/auth/forgot-password`. API trả cùng thông báo và mã 202 cho mọi email hợp lệ. Chỉ tài khoản đã xác thực email và đang mở mới nhận liên kết. API giới hạn theo IP và theo tài khoản.
- Link dùng fragment `/reset-password#token=...`, có hạn 30 phút. Web xóa fragment sau khi đọc. API lưu hash token trong bảng `password_resets`. Notification dùng mẫu `password_reset` với scope `email:password-reset`.
- `POST /api/auth/reset-password` đổi mật khẩu, đánh dấu token đã dùng, vô hiệu hóa các link còn lại và thu hồi refresh token trong cùng transaction. Sau đó người dùng đăng nhập lại bằng mật khẩu mới.
