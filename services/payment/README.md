# Payment · Thanh toán giả lập

D3 mô phỏng việc khách xác nhận hoặc từ chối thanh toán. Service lưu phiên và sự kiện kết quả trong schema `payment` của PostgreSQL. D4 gửi sự kiện về Core bằng webhook có chữ ký HMAC. D6 sẽ dùng kết quả đã xác minh để cập nhật đơn đặt vé.

## Chạy bằng Docker Compose

Sao chép cấu hình từ `.env.example`. Đặt `PAYMENT_API_KEY` từ 32 ký tự trở lên cho lời gọi nội bộ. `PAYMENT_PUBLIC_URL` là origin trình duyệt dùng để mở checkout. Đặt `PAYMENT_RETURN_URL` thành trang kết quả của frontend. Với web chạy bằng Compose, dùng `http://localhost:8080/booking/payment-result`.

```sh
docker compose up -d --build db payment
npm test -w services/payment
```

Payment mặc định chạy ở cổng `4001` và tự tạo schema, chạy migration lúc khởi động. Khi chạy Payment trực tiếp bằng `npm run dev:payment`, cấu hình `DATABASE_URL_PAYMENT` trỏ vào CSDL `cinema_payment`. Đặt `DATABASE_URL_TEST` trỏ vào `cinema_test` để chạy các bài kiểm thử tích hợp.

## API

| Endpoint | Hành vi |
| --- | --- |
| `POST /api/internal/payment-sessions` | Nhận `bookingId`, `amount` nguyên dương theo VND, `currency: "VND"` và `expiresAt` theo ISO 8601. Bắt buộc có `X-Service-Api-Key`, `Authorization: Bearer <token service>` và `Idempotency-Key`. Trả `201` với `{ data: { paymentId, checkoutUrl, expiresAt } }`. |
| `POST /api/internal/payments/:paymentId/refunds` | Nhận `bookingId` và `reason` từ 1 đến 200 ký tự, cùng các header như trên. Trả `200` với `{ data: { paymentId, bookingId, status: "refunded", refundedAt } }`. |
| `GET /api/checkout/:checkoutToken` | Mở trang thanh toán giả lập của phiên tương ứng. |
| `POST /api/checkout/:checkoutToken` | Nhận form `result=succeeded` hoặc `result=failed` từ trang cùng origin. Trả `303` về URL frontend đã cấu hình, kèm `bookingId`. |
| `GET /api/openapi.json` | Đặc tả OpenAPI 3.1 của Payment. |
| `GET /health`, `GET /health/ready` | Kiểm tra liveness và kết nối PostgreSQL. |

Mở `checkoutUrl` trong response và chọn kết quả giả lập. Payment chỉ chuyển một lần từ `pending` sang `succeeded`, `failed` hoặc `expired`. Sau khi chốt, thao tác lặp giữ nguyên kết quả. Cùng idempotency key và cùng payload trả cùng phiên. Đổi payload với cùng khóa hoặc tạo thêm phiên cho cùng đơn trả `409`.

Bảng `payment_sessions` lưu phiên và bảng `payment_events` lưu sự kiện kết quả. Payment ghi trạng thái cuối và sự kiện trong cùng transaction. Phiên đến hạn được chuyển sang `expired` khi mở checkout hoặc bởi tác vụ định kỳ. Trang frontend nhận lại `bookingId` để tra cứu trạng thái đơn khi luồng đặt vé được tích hợp.

Hoàn tiền là giả lập và không gửi webhook. Mỗi thanh toán `succeeded` được hoàn toàn bộ một lần. Gọi lặp trả cùng kết quả với mọi idempotency key và giữ lý do của lần đầu. Không tìm thấy thanh toán hoặc sai `bookingId` trả `404`. Thanh toán chưa thành công trả `409 PAYMENT_NOT_REFUNDABLE`.

## Token giữa các service

Core ký token Ed25519 hạn 60 giây bằng `SERVICE_AUTH_PRIVATE_KEY`. Payment và Notification xác minh bằng `SERVICE_AUTH_PUBLIC_KEY`. Tạo cặp khóa bằng lệnh sau rồi chép hai dòng kết quả vào `.env`. Mỗi môi trường dùng một cặp riêng.

```sh
npm run keys:service
```

| Service nhận | `aud` | `scope` |
| --- | --- | --- |
| Payment | `cinema-payment` | `payments:create` hoặc `payments:refund` |
| Notification | `cinema-notification` | `email:verification` hoặc `email:ticket` |

Thiếu hoặc sai API key, chữ ký, `aud`, hoặc token hết hạn trả `401`. Token hợp lệ nhưng thiếu scope trả `403`. Service chưa có khóa công khai vẫn khởi động và từ chối mọi lời gọi nội bộ.

## Webhook về Core

```mermaid
sequenceDiagram
  participant P as Payment
  participant C as Core
  P->>P: Chốt phiên và lưu sự kiện trong một transaction
  P->>C: POST /api/payments/webhook, timestamp và chữ ký
  C->>C: Kiểm tra chữ ký, thời điểm, payload
  C->>C: Lưu theo eventId duy nhất
  C-->>P: 204
  P->>P: Ghi delivered_at
```

Payment gửi tới `CORE_WEBHOOK_URL` và chỉ ghi `delivered_at` khi Core trả `204`. Các trường hợp khác được gửi lại sau 15 giây, mỗi lần chờ gấp đôi và tối đa 16 phút, cho tới khi Core nhận. Mỗi lần gửi giữ nguyên `eventId` và payload, còn timestamp và chữ ký được tạo mới.

Chữ ký là HMAC-SHA256 dạng hex của `<timestamp>.<raw body>` với khóa `PAYMENT_WEBHOOK_SECRET`, đặt trong `X-Webhook-Signature`. `X-Webhook-Timestamp` là Unix giây.
