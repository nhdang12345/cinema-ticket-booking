# Payment · Thanh toán giả lập

D3 mô phỏng việc khách xác nhận hoặc từ chối thanh toán. Service lưu phiên và sự kiện kết quả trong schema `payment` của PostgreSQL. D4 sẽ gửi và xác minh webhook có chữ ký HMAC. D6 sẽ dùng kết quả đã xác minh để cập nhật đơn đặt vé.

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
| `POST /api/internal/payment-sessions` | Nhận `bookingId`, `amount` nguyên dương theo VND, `currency: "VND"` và `expiresAt` theo ISO 8601. Bắt buộc có `X-Service-Api-Key` và `Idempotency-Key`. Trả `201` với `{ data: { paymentId, checkoutUrl, expiresAt } }`. |
| `GET /api/checkout/:checkoutToken` | Mở trang thanh toán giả lập của phiên tương ứng. |
| `POST /api/checkout/:checkoutToken` | Nhận form `result=succeeded` hoặc `result=failed` từ trang cùng origin. Trả `303` về URL frontend đã cấu hình, kèm `bookingId`. |
| `GET /api/openapi.json` | Đặc tả OpenAPI 3.1 của Payment. |
| `GET /health`, `GET /health/ready` | Kiểm tra liveness và kết nối PostgreSQL. |

Mở `checkoutUrl` trong response và chọn kết quả giả lập. Payment chỉ chuyển một lần từ `pending` sang `succeeded`, `failed` hoặc `expired`. Sau khi chốt, thao tác lặp giữ nguyên kết quả. Cùng idempotency key và cùng payload trả cùng phiên. Đổi payload với cùng khóa hoặc tạo thêm phiên cho cùng đơn trả `409`.

Bảng `payment_sessions` lưu phiên và bảng `payment_events` lưu sự kiện kết quả. Payment ghi trạng thái cuối và sự kiện trong cùng transaction. Phiên đến hạn được chuyển sang `expired` khi mở checkout hoặc bởi tác vụ định kỳ. Trang frontend nhận lại `bookingId` để tra cứu trạng thái đơn khi luồng đặt vé được tích hợp.
