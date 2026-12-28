# Nhận kết quả thanh toán · D4, D6

Module nhận webhook từ service Payment, kiểm tra chữ ký, rồi cập nhật đơn đặt vé. Đây là nơi duy nhất Core ghi nhận khách đã trả tiền: việc trình duyệt quay về trang kết quả không chứng minh gì.

| Method | Path (sau `/api`) | Ai gọi | Kết quả |
| --- | --- | --- | --- |
| POST | `/payments/webhook` | Service Payment | 204, không có body |

## Các file

| File | Việc |
| --- | --- |
| `router.js` | Đọc raw body (tối đa 10 KB), kiểm tra chữ ký và thời điểm, rồi mới parse JSON |
| `schemas.js` | Payload hợp lệ: `eventId`, `type`, `paymentId`, `bookingId`, `amount`, `currency: "VND"`, `occurredAt`. Trường lạ bị từ chối |
| `service.js` | Lưu sự kiện và đổi trạng thái đơn trong một transaction |
| `openapi.js` | Mô tả endpoint cho Swagger |

## Kiểm tra chữ ký

Payment gửi hai header:

- `X-Webhook-Timestamp`: thời điểm ký, tính bằng giây.
- `X-Webhook-Signature`: HMAC-SHA256 dạng hex của `<timestamp>.<raw body>`, khóa là `PAYMENT_WEBHOOK_SECRET`.

Core so sánh bằng `timingSafeEqual` và chỉ nhận thời điểm lệch tối đa 5 phút. Router phải được gắn **trước** `express.json()`: chữ ký tính trên đúng những byte đã nhận, parse rồi ghép lại JSON có thể ra byte khác.

| HTTP | Mã | Khi nào |
| --- | --- | --- |
| 400 | `INVALID_JSON`, `VALIDATION_ERROR` | Chữ ký đúng nhưng nội dung sai |
| 401 | `INVALID_WEBHOOK_SIGNATURE` | Thiếu hoặc sai chữ ký, thời điểm lệch quá 5 phút |
| 409 | `IDEMPOTENCY_CONFLICT` | `eventId` đã nhận với nội dung khác |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá lớn |
| 503 | `SERVICE_UNAVAILABLE` | Chưa cấu hình `PAYMENT_WEBHOOK_SECRET` |

## Xử lý sự kiện

- **Gửi lặp an toàn.** `eventId` là khóa duy nhất trong bảng `payment_webhook_events`. Nhận lại cùng nội dung thì trả 204 và không làm gì thêm.
- **`payment.succeeded`:** đơn còn hạn và còn đủ ghế thì xác nhận, cấp mỗi ghế một vé, xếp hàng gửi email. Tiền về muộn thì hoàn tiền chứ không xếp lại ghế.
- **`payment.failed`, `payment.expired`:** đóng đơn đang chờ và nhả ghế.
- **Sai `paymentId` hoặc số tiền:** lưu sự kiện, ghi cảnh báo vào log, không đổi đơn.

Bảng đầy đủ các trường hợp và thứ tự khóa nằm trong [README của bookings](../bookings/README.md#xử-lý-webhook). Phía gửi và lịch gửi lại nằm trong [README của Payment](../../../../payment/README.md).

## Kiểm tra

Từ `services/api`. Lệnh thứ hai cần `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test`.

```powershell
npx.cmd vitest run test/payment-webhook.test.js
npx.cmd vitest run --config vitest.db.config.js test/database/payment-events.test.js
```
