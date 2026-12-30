# D6 · Đặt vé và thanh toán

Khách đã giữ ghế (D5) thì tạo **đơn**, trả tiền ở service Payment, rồi nhận **vé** qua email. Module này lo phần ở giữa: chốt giá, chờ kết quả thanh toán, cấp vé hoặc hoàn tiền.

Phần tra cứu, hủy vé và soát vé (D7) nằm trong các file `manage-*.js` cùng thư mục.

## Toàn cảnh

```text
 Trình duyệt                Core API                    Payment          Notification
     │  POST /bookings          │                          │                   │
     │ ───────────────────────► │ chốt giá, tạo đơn        │                   │
     │  POST .../payment-sessions                          │                   │
     │ ───────────────────────► │ ── tạo phiên ──────────► │                   │
     │ ◄─────── checkoutUrl ─── │                          │                   │
     │ ───────────── khách trả tiền ─────────────────────► │                   │
     │                          │ ◄── webhook có chữ ký ── │                   │
     │                          │ xác nhận đơn, cấp vé     │                   │
     │                          │ ── email vé (hàng đợi) ────────────────────► │
```

Trang web **không** tự báo "đã trả tiền". Core chỉ tin webhook có chữ ký từ Payment.

## Trạng thái đơn

```text
                         ┌─────────────────┐
 POST /bookings ───────► │ pending_payment │
                         └─────────────────┘
        ┌──────────────────┬──────┴───────────┬──────────────────┐
        │ trả tiền         │ trả tiền         │ quá hạn          │ khách hủy (D7)
        │ thành công       │ thất bại         │                  │
        ▼                  ▼                  ▼                  ▼
  ┌───────────┐   ┌────────────────┐    ┌─────────┐        ┌───────────┐
  │ confirmed │   │ payment_failed │    │ expired │        │ cancelled │
  └───────────┘   └────────────────┘    └─────────┘        └───────────┘
        │                                                        ▲
        └───────────────── khách hủy (D7) ───────────────────────┘
```

| Trạng thái | Ghế | Vé |
| --- | --- | --- |
| `pending_payment` | Đang giữ tới `paymentExpiresAt` | Chưa có |
| `confirmed` | Đã bán | Mỗi ghế một vé |
| `payment_failed`, `expired` | Đã nhả | Không có |
| `cancelled` | Đã nhả | Không có, hoặc đã vô hiệu |

`refundStatus` là chuyện riêng: `none` → `pending` → `refunded` hoặc `failed`. `failed` nghĩa là Payment từ chối hẳn, cần người xử lý tay.

Đơn quá hạn được API báo là `expired` ngay, kể cả khi job dọn chưa chạy tới.

## Endpoint

Path tương đối với `/api`. Thành công trả `{ data: ... }`; mọi route đặt `Cache-Control: no-store`.

| Method | Path | Ai gọi được | Cần gửi | Kết quả |
| --- | --- | --- | --- | --- |
| POST | `/bookings` | Khách vãng lai, customer | Header `X-Hold-Token`, `Idempotency-Key` (UUID); body gồm `holdId`, `combos`, `contact` | 201, chi tiết đơn |
| POST | `/bookings/:id/payment-sessions` | Chủ đơn | JWT (đơn của tài khoản) hoặc `X-Hold-Token` (đơn vãng lai); không cần body | 201, gồm `paymentId`, `checkoutUrl`, `expiresAt` |

- **Giá được chốt lúc tạo đơn.** Rạp đổi giá sau đó không ảnh hưởng đơn cũ. Giá do server tính, client không gửi giá.
- **Hạn thanh toán** là hạn của lượt giữ ghế, không được cộng thêm.
- **`Idempotency-Key`** giúp gửi lại an toàn khi mất mạng: cùng key và cùng nội dung thì nhận lại đúng đơn đó.
- **Gọi lại `payment-sessions`** nhận cùng một phiên, nên khách bấm hai lần không bị trả tiền hai lần.
- Khách giữ ghế khi chưa đăng nhập rồi đăng nhập trước khi đặt: đơn thuộc về tài khoản đó.

## Lỗi

| HTTP | Mã | Khi nào |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Sai body, query, ID; thiếu/sai `Idempotency-Key` |
| 401 | `UNAUTHORIZED` | JWT sai, tài khoản bị khóa, thiếu hoặc sai dạng `X-Hold-Token` |
| 403 | `FORBIDDEN` | Role khác customer |
| 404 | `NOT_FOUND` | Không có lượt giữ/đơn, sai token, sai chủ, combo không có hoặc ngừng bán |
| 409 | `HOLD_EXPIRED` | Lượt giữ ghế đã hết hạn |
| 409 | `INVALID_HOLD_STATE` | Lượt giữ đã nhả, hoặc đã thành đơn bằng một key khác |
| 409 | `IDEMPOTENCY_CONFLICT` | Cùng key nhưng nội dung khác |
| 409 | `SHOWTIME_NOT_BOOKABLE`, `PRICE_RULE_MISSING` | Suất không nhận đặt vé hoặc thiếu giá |
| 409 | `PAYMENT_WINDOW_CLOSED` | Đơn đã đóng hoặc quá hạn thanh toán |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá lớn |
| 429 | `RATE_LIMITED` | Gửi quá nhiều request |
| 503 | `SERVICE_UNAVAILABLE` | Chưa gọi được Payment; thử lại được |

## Xử lý webhook

Code: [payments/service.js](../payments/service.js). Lưu sự kiện và đổi trạng thái đơn trong **cùng một transaction**: hoặc cả hai xong, hoặc không gì cả.

**Bước 1 · Sự kiện có dùng được không?** Xét từ trên xuống.

| Tình huống | Lưu sự kiện | Trả | Đơn |
| --- | --- | --- | --- |
| Đã nhận, cùng nội dung | Đã có | 204 | Không đổi |
| Đã nhận mã này, khác nội dung | Giữ bản đầu | 409 | Không đổi |
| Không có đơn | Có | 204 | – |
| Sai `paymentId` hoặc số tiền | Có, kèm cảnh báo trong log | 204 | Không đổi |
| Đơn chưa lưu `payment_id` (Core bị timeout khi tạo phiên) | Có | 204 | Lưu `payment_id` từ sự kiện, rồi theo bước 2 |
| Còn lại | Có | 204 | Theo bước 2 |

**Bước 2 · Đơn đổi thế nào?**

| Đơn đang là | `payment.succeeded` | `payment.failed` | `payment.expired` |
| --- | --- | --- | --- |
| `pending_payment`, còn hạn, còn đủ ghế | `confirmed`, cấp vé, gửi email | `payment_failed`, nhả ghế | `expired`, nhả ghế |
| `pending_payment`, quá hạn hoặc mất ghế | `expired`, nhả ghế, **hoàn tiền** | `payment_failed`, nhả ghế | `expired`, nhả ghế |
| `payment_failed`, `expired`, `cancelled`, chưa ghi nhận tiền | Giữ trạng thái, **hoàn tiền** | Không đổi | Không đổi |
| Đã ghi nhận tiền (`confirmed`, đang hoặc đã hoàn) | Không đổi | Không đổi | Không đổi |

> **Vì sao tiền về muộn thì hoàn chứ không xếp lại ghế?** Quá hạn thì ghế có thể đã thuộc về khách khác. Hoàn tiền luôn đúng; xếp lại ghế thì có lúc bán trùng.

## Thứ tự khóa

Khóa bắt các request chạm cùng dữ liệu phải xếp hàng. Mọi nơi lấy khóa cùng một thứ tự để không chờ nhau mãi (deadlock).

```text
Tạo đơn:                      1. suất (FOR SHARE)  →  2. seat_holds  →  3. combo (FOR SHARE)  →  ghi
Webhook, hủy, job quá hạn:    1. bookings  →  2. seat_holds  →  3. seat_hold_seats, theo seat_id  →  ghi
```

Giờ luôn được đọc **sau khi có khóa**: thời gian chờ khóa cũng tính vào hạn. Không gọi HTTP khi đang mở transaction.

## Hàng đợi `booking_jobs`

Gửi email và hoàn tiền là gọi sang service khác, có thể lỗi. Nên lúc đổi trạng thái, đơn chỉ **ghi việc cần làm** vào bảng `booking_jobs`; worker trong [jobs.js](./jobs.js) làm sau.

```text
 nhận việc tới hạn ──► đặt sẵn lịch thử lại ──► gọi service ──► xong: ghi finished_at
 (SKIP LOCKED)         15s, 30s, 1p ... 16p          │
        ▲                                            └─► lỗi, hoặc process dừng
        └──────────────── tới lịch thì làm lại ◄───────────┘
```

| Việc | Xong khi | Thử lại khi |
| --- | --- | --- |
| `ticket_email` | Notification trả 202, hoặc đơn không còn `confirmed` | Kết quả khác, lỗi mạng |
| `refund` | 200 → `refunded`; 404/409 → `failed` | Kết quả khác, lỗi mạng |

- `SKIP LOCKED` giúp nhiều worker chạy cùng lúc mà không nhận trùng việc.
- Có thể gọi lặp nếu process dừng đúng lúc vừa gọi xong. `Idempotency-Key` cố định (`ticket-email:<bookingId>`, `refund:<paymentId>`) để service nhận bỏ qua lần lặp.
- CSDL chỉ lưu **hash** của token QR. Token thật được tính lại từ ID vé và `JWT_ACCESS_SECRET`, nên đổi khóa này thì vé chưa gửi sẽ có QR sai.
- Worker cũng đóng các đơn quá hạn và nhả ghế, 30 giây một lần, mỗi lô 50 đơn.

## Cấu hình

| Biến | Dùng để |
| --- | --- |
| `PAYMENT_SERVICE_URL`, `PAYMENT_API_KEY` | Gọi Payment |
| `NOTIFICATION_SERVICE_URL`, `NOTIFICATION_API_KEY` | Gọi Notification |
| `SERVICE_AUTH_PRIVATE_KEY` | Ký token Ed25519 hạn 60 giây cho mỗi lần gọi |
| `PAYMENT_WEBHOOK_SECRET` | Kiểm chữ ký webhook |

Thiếu khóa thì API vẫn chạy: mở phiên thanh toán trả 503, còn email và hoàn tiền nằm chờ trong hàng đợi.

## Kiểm tra

Từ `services/api`:

```powershell
npx.cmd vitest run test/bookings.test.js test/bookings-openapi.test.js
```

Test với PostgreSQL cần `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test`:

```powershell
npx.cmd vitest run --config vitest.db.config.js test/database/bookings.test.js test/database/payment-events.test.js
```
