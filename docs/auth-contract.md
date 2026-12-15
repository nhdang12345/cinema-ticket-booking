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

## 4. Cookie và Proxy khi deploy

- Trong `services/api/src/app.js`, `app.set('trust proxy', config.TRUST_PROXY)` được bật (mặc định `1` cho Render/Vercel) để `express-rate-limit` và `pino-http` lấy đúng IP thật qua `X-Forwarded-For`.
- Khi deploy HTTPS (production):
  - `COOKIE_SECURE=true` (mặc định tự bật khi `NODE_ENV=production`).
  - Nếu SPA và API khác domain (cross-site), cân nhắc proxy `/api/*` qua cùng domain ở Vercel/Nginx để giữ `SameSite=Strict` hoạt động ổn định.
