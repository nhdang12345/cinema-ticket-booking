# Notification · Email xác thực và vé QR

Dịch vụ nhận yêu cầu từ Core, lưu vào PostgreSQL rồi gửi qua SMTP (Nodemailer) hoặc API của Brevo. Môi trường development dùng Mailpit. Vé có một ảnh PNG QR cho mỗi đơn vị ghế và hiển thị giờ chiếu theo giờ Việt Nam.

## Chạy với Compose

Thêm `NOTIFICATION_API_KEY` từ `.env.example` vào `.env` nếu đang dùng cấu hình cũ. Chạy từ gốc repo:

```sh
docker compose up -d --build db mailpit notification
npm test -w services/notification
```

API dịch vụ ở `http://localhost:4002`. Mở hộp thư [Mailpit](http://localhost:8025) để xem hai mẫu email. Compose dùng CSDL `cinema_notification` và SMTP `mailpit:1025`. Service tự tạo schema `notification` và chạy migration khi khởi động.

Khi chạy `npm run dev -w services/notification` ngoài Docker, giữ `db` và `mailpit` đang chạy. Dùng `DATABASE_URL_NOTIFICATION`, `SMTP_HOST=localhost` và `SMTP_PORT=1025` trong `.env`.

## Cách gửi email

| Môi trường | Cấu hình | Mã QR trong vé |
| --- | --- | --- |
| Local, CI | `SMTP_HOST`, `SMTP_PORT` trỏ tới Mailpit | Ảnh nhúng trong nội dung thư |
| Render | `BREVO_API_KEY` | File PNG đính kèm, tên file có số ghế |

Có `BREVO_API_KEY` thì service gửi qua [API của Brevo](https://developers.brevo.com/reference/send-transac-email) và bỏ qua `SMTP_*`. Lý do: gói miễn phí của Render [chặn cổng SMTP](https://render.com/docs/outbound-connections). API này không hỗ trợ ảnh nhúng bằng `cid:` nên mã QR được đính kèm.

- Key chỉ cần quyền gửi email giao dịch. `MAIL_FROM` phải là địa chỉ đã xác minh ở Brevo → Senders.
- Gửi lỗi thì log có `reason`, ví dụ `BREVO_401_unauthorized` (sai key hoặc IP bị chặn), `BREVO_403_permission_denied` (thiếu quyền hoặc tài khoản chưa kích hoạt), `ECONNECTION` (SMTP). Log không chứa địa chỉ người nhận.

## API

| Method và path | Kết quả |
| --- | --- |
| POST `/api/internal/notifications/email` | Lưu yêu cầu gửi, trả `202` với `{ "data": { "notificationId": "...", "status": "queued" } }`. |
| GET `/api/openapi.json` | OpenAPI 3.1 sinh từ schema Zod. |
| GET `/health`, GET `/health/ready` | Liveness và kiểm tra kết nối PostgreSQL. |

Core gửi `X-Service-Api-Key` với giá trị `NOTIFICATION_API_KEY`, token service trong `Authorization: Bearer`, cùng `Idempotency-Key` gồm 1–128 ký tự ASCII từ nhóm chữ, số, dấu chấm, gạch dưới, dấu hai chấm hoặc dấu gạch ngang. Dùng một khóa ổn định cho mỗi email nghiệp vụ. Gửi lại cùng khóa và payload trả cùng ID và trạng thái hiện tại. Cùng khóa khác payload trả `409 IDEMPOTENCY_CONFLICT`. Mẫu `verify_email` cần scope `email:verification` và mẫu `ticket` cần `email:ticket`. [Cách tạo khóa và kiểm tra token](../payment/README.md#token-giữa-các-service)

### Email xác thực

```json
{
  "template": "verify_email",
  "recipient": "guest@example.test",
  "data": {
    "fullName": "Nguyễn Minh",
    "verificationUrl": "http://localhost:5173/verify-email#token=demo-token"
  }
}
```

### Vé QR

```json
{
  "template": "ticket",
  "recipient": "guest@example.test",
  "data": {
    "bookingCode": "DEMO-BOOKING",
    "showtime": {
      "movieTitle": "Phim mẫu",
      "cinemaName": "Cinema Hà Nội",
      "roomName": "Phòng 1",
      "startsAt": "2026-12-20T12:30:00Z"
    },
    "tickets": [
      { "seatLabel": "A1", "qrToken": "sample-ticket-token-01" }
    ]
  }
}
```

Core cấp link xác thực và token QR. Notification dùng payload để trình bày nội dung email. Hàng đợi thử gửi tối đa 3 lần, chờ 15 rồi 30 giây sau lỗi gửi. Khi chuyển sang `sent` hoặc `failed`, service xóa payload chứa dữ liệu nhạy cảm và giữ ID, hash cùng trạng thái để xử lý yêu cầu lặp.

Các worker khóa hàng bằng PostgreSQL để tránh gửi đồng thời. Máy chủ email xác nhận việc nhận thư và PostgreSQL ghi trạng thái trong hai hệ thống riêng. Nếu tiến trình dừng giữa hai thao tác, lần gửi lại có thể tạo thêm bản sao (qua SMTP thì cùng `Message-ID`).

Chạy test PostgreSQL của hàng đợi bằng `npm test -w services/notification` khi `DATABASE_URL_TEST` trỏ vào `cinema_test`. Test tạo schema riêng và không dùng dữ liệu phát triển.
