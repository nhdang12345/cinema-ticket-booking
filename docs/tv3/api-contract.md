# C3 · Hợp đồng API đặt vé

Bản đề xuất để TV1, TV2 và TV3 review trước khi triển khai D1–D10. Các route mới trong tài liệu chưa được triển khai. Nền đã có gồm schema catalog, dữ liệu mẫu, API combo, hai hàm tính giá/đọc combo của B4 và API suất chiếu B5/B6. [Yêu cầu đồ án](../../REQUIREMENTS.md) · [Hợp đồng TV2](../tv2/api.md)

## Quy ước chung

- Các path dưới đây là đường dẫn đầy đủ tính từ origin của từng service. API nghiệp vụ của Core, Payment và Notification đều đặt dưới `/api`, gồm webhook `/api/payments/webhook` theo Compose và Render. Auth thuộc TV1 dưới `/api/auth`. Với API client của SPA đã có base `/api`, truyền path tương đối như `/bookings` để tránh `/api/api`.
- Request/response nghiệp vụ dùng JSON và tên trường camelCase. ID nội bộ dùng UUID. Thời điểm dùng ISO 8601 UTC. UI hiển thị theo `Asia/Ho_Chi_Minh`. Tiền là số nguyên VND. Server kiểm chứng body, path và query bằng Zod.
- Chi tiết trả `{ "data": { ... } }`. Danh sách phân trang trả `{ "data": [], "pagination": { "page": 1, "pageSize": 20, "total": 0, "totalPages": 0 } }`. Mặc định `page=1`, `pageSize=20`, tối đa 100. Trang vượt cuối trả mảng rỗng. Chỉ nhận trường sort đã liệt kê cho endpoint và thêm `id:asc` để thứ tự ổn định.
- Lỗi trả `{ "error": { "code": "SEAT_UNAVAILABLE", "message": "Ghế vừa được giữ hoặc đặt" } }`. Lỗi kiểm chứng có thể thêm `details` gồm `location`, `field`, `message`. UI xử lý theo `code`.
- Response có `x-request-id`. Chuyển tiếp mã này khi gọi liên service. Dùng `Cache-Control: no-store` cho dữ liệu cá nhân, hold, phiên thanh toán và trạng thái ghế. Áp dụng rate limit riêng cho giữ ghế, tra cứu, hủy và soát vé. Đặt timeout cho lời gọi nội bộ.
- Các POST tạo hold, đơn, phiên thanh toán và yêu cầu gửi email dùng `Idempotency-Key`, giới hạn theo người gọi và thao tác. Cùng khóa và payload trả kết quả của yêu cầu đầu. Cùng khóa nhưng payload khác trả `409 IDEMPOTENCY_CONFLICT`. Client tạo khóa mới khi người dùng thực hiện một thao tác mới.

## API lõi

| Mã | Method và path | Quyền và dữ liệu vào | Thành công |
| --- | --- | --- | --- |
| D5 | GET `/api/showtimes/:showtimeId/seat-availability` | Công khai. Dùng cùng ID với sơ đồ ghế của TV2. | `200` với `showtimeId`, `asOf`, `seats: [{ seatId, status }]`. Trạng thái `available/held/booked`. |
| D5 | POST `/api/showtimes/:showtimeId/holds` | Guest hoặc customer. Body `{ seatIds }`. | `201` với `holdId`, `holdToken`, `showtimeId`, `seatIds`, `expiresAt`. `holdToken` là bí mật ngẫu nhiên dùng để chứng minh quyền giữ ghế. |
| D5 | DELETE `/api/holds/:holdId` | Cùng chủ hold. Gửi `X-Hold-Token` và Bearer token nếu hold được tạo khi đăng nhập. | `204` cho hold đã nhả hoặc đã hết hạn của người gọi. Hold đã chuyển thành đơn trả `409 INVALID_HOLD_STATE`. |
| D6 | POST `/api/bookings` | Guest hoặc customer. Gửi `X-Hold-Token`. Body `{ holdId, combos: [{ comboId, quantity }], contact: { fullName, email, phone? } }`. | `201` với chi tiết đơn, mã đặt chỗ và hạn thanh toán. Tạo đơn và chốt giá trong cùng transaction. |
| D6 | POST `/api/bookings/:bookingId/payment-sessions` | Chủ đơn đăng nhập hoặc guest với `X-Hold-Token` gắn với đơn, còn hạn thanh toán. Body rỗng. | `201` với `paymentId`, `checkoutUrl`, `expiresAt`. Một đơn dùng một phiên đang hoạt động. |
| D7 | POST `/api/bookings/lookup` | Body `{ bookingCode, email }`. Dùng cho guest và trang kết quả thanh toán khi cần đọc lại trạng thái. | `200` với bản tra cứu đã che thông tin liên hệ và trạng thái vé. |
| D7 | POST `/api/bookings/cancel` | Guest. Body `{ bookingCode, email }`. | `200` với trạng thái đơn sau hủy và `refundStatus`. |
| D7 | GET `/api/me/bookings`, GET `/api/me/bookings/:bookingId` | Customer. Lọc bắt buộc theo ID từ token. Danh sách nhận `page`, `pageSize`, `status`, `sort=createdAt:asc\|desc` (mặc định `desc`). | `200` với danh sách phân trang hoặc chi tiết đơn của khách. |
| D7 | POST `/api/me/bookings/:bookingId/cancel` | Customer là chủ đơn. Body rỗng. | `200` với trạng thái đơn sau hủy và `refundStatus`. |
| D7 | GET `/api/admin/bookings` | Manager đúng rạp hoặc admin. Nhận `page`, `pageSize`, `showtimeId`, `cinemaId`, `status`, `sort=createdAt:asc\|desc` (mặc định `desc`). | `200` với danh sách đặt chỗ phân trang, đã lọc phạm vi truy cập. |
| D7 | GET `/api/admin/showtimes/:showtimeId/attendees` | Staff/manager đúng rạp hoặc admin. Nhận `page`, `pageSize`, `status=issued\|checked_in`. Sắp theo nhãn ghế tăng dần. | `200` với danh sách phân trang gồm `ticketId`, `seatLabel`, `guestName`, `status`, `checkedInAt`. |
| D7 | POST `/api/admin/showtimes/:showtimeId/check-ins` | Staff/manager đúng rạp hoặc admin. Body `{ qrToken }`. | `200` với `ticketId`, `seatLabel`, `status: "checked_in"`, `checkedInAt`. Quét lại trả `409 TICKET_ALREADY_CHECKED_IN`. |

Chi tiết đơn gồm `id`, `bookingCode`, `status`, `refundStatus`, `createdAt`, `paymentExpiresAt`, suất chiếu và snapshot ghế/combo với đơn giá, số lượng và `totalAmount`. Sau xác nhận, vé công khai chỉ có `id`, `seatLabel`, `status`. Kết quả tra cứu dùng email đã che, bỏ điện thoại và tên đầy đủ. Token hold và token QR chỉ xuất hiện trong phản hồi tạo hold và nội dung vé gửi qua email tương ứng. Không đưa mã đặt chỗ, email, token hay bí mật service vào log. UI giữ dữ liệu tra cứu trong phiên hiện tại và gửi qua body, không ghép vào URL.

Ghế thuộc hold còn hạn hoặc đơn `pending_payment` còn hạn có trạng thái `held`. Ghế thuộc đơn `confirmed` có trạng thái `booked`. Khi không còn quyền giữ hay đặt có hiệu lực, ghế trở về `available`.

## Giữ ghế, thanh toán và vòng đời vé

1. **Giữ ghế.** TV2 cung cấp sơ đồ tĩnh ở `GET /showtimes/:id/seat-map`. TV3 trả trạng thái theo `seatId`. Backend kiểm tra suất đang `on_sale` và chưa tới giờ chiếu, xác minh ghế thuộc phòng, kiểm tra quy tắc ghế lẻ và khóa theo thứ tự ID. Chỉ một hold hoặc đơn còn hiệu lực được chiếm mỗi cặp suất–ghế. Yêu cầu nhiều ghế thành công hoặc thất bại toàn bộ. Hạn đề xuất là 10 phút, tối đa 8 đơn vị ghế mỗi hold, cộng quota theo chủ thể/IP. Một ghế đôi là một đơn vị bán.
2. **Tạo đơn.** Hold còn hiệu lực chuyển sang `converted`, đơn bắt đầu ở `pending_payment`. Đơn nhận thời hạn còn lại của hold. Dùng snapshot `showtime_prices` và giá combo tại thời điểm tạo đơn. Đọc combo bằng `getActiveCombos({ comboIds, trx })` và tính ghế bằng `calculateSeatSubtotal({ seatTypes, seatPrices })`. Server tính tổng và gửi sang Payment.
3. **Xác nhận.** Payment ghi `pending → succeeded/failed/expired` và gửi webhook. Core chỉ xác nhận đơn khi đã xác thực webhook, ID phiên khớp, số tiền và tiền tệ khớp, đơn còn `pending_payment` và còn hạn lúc quyết định dưới khóa. Ghi đơn `confirmed`, đánh dấu ghế đã bán và phát một vé QR cho mỗi đơn vị ghế trong cùng transaction. Ghi việc gửi mail để thử lại sau khi commit. Trang trả về từ Payment chỉ dẫn khách quay lại xem trạng thái core.
4. **Thất bại hoặc hết hạn.** Đơn thanh toán thất bại chuyển `payment_failed`. Khi hết hạn, ghế có thể được giữ lại ngay cả khi job định kỳ chưa dọn. Đơn chuyển `expired`. Webhook thành công đến sau hạn hoặc sau khi đơn đã hủy/thất bại được ghi nhận với quyết định bỏ qua xác nhận vé. Yêu cầu hoàn tiền giả lập theo ID giao dịch, giữ nguyên đơn và quyền sở hữu ghế hiện tại.
5. **Hủy và soát vé.** Đề xuất cho hủy đơn chờ thanh toán và đơn đã xác nhận trước giờ chiếu ít nhất 60 phút nếu chưa có vé nào được soát. Hủy chuyển đơn `cancelled`, thu hồi toàn bộ vé, nhả ghế và tạo yêu cầu hoàn tiền nếu đã thu tiền. `refundStatus` độc lập với trạng thái đơn, gồm `none/pending/refunded/failed`. QR chứa token ngẫu nhiên và soát vé chuyển `issued → checked_in` đúng một lần. Hủy chuyển vé `issued → void`. Hủy, duyệt webhook và soát vé cùng khóa đơn trước khi quyết định trạng thái.

## Payment, webhook và Notification

| Service và path | Hợp đồng |
| --- | --- |
| Payment · POST `/api/internal/payment-sessions` | Core gửi `{ bookingId, amount, currency: "VND", expiresAt }`. Payment lưu phiên và trả `201` với `paymentId`, `checkoutUrl`, `expiresAt`. Lấy URL quay về từ cấu hình đã kiểm chứng. Hai bên giữ dữ liệu của mình và chỉ trao đổi ID qua API. |
| Payment · GET `/api/checkout/:checkoutToken`, POST `/api/checkout/:checkoutToken` | GET mở trang HTML giả lập theo token ngẫu nhiên của phiên. POST nhận kết quả `succeeded/failed` từ form của trang mô phỏng, ghi trạng thái một lần rồi điều hướng `303` về SPA. Trang dùng xác minh Origin/CSRF cho thao tác ghi. |
| Core · POST `/api/payments/webhook` | Body `{ eventId, type, paymentId, bookingId, amount, currency, occurredAt }`. `type` là `payment.succeeded`, `payment.failed` hoặc `payment.expired`. Trả `204` sau khi lưu quyết định, kể cả khi nhận lại cùng sự kiện đã xử lý. |
| Payment · POST `/api/internal/payments/:paymentId/refunds` | Core gửi `{ bookingId, reason }`. Một lần hoàn toàn phần cho một giao dịch thành công. Trả `200` với trạng thái hoàn tiền giả lập. Dùng idempotency key ổn định theo giao dịch để core có thể thử lại. |
| Notification · POST `/api/internal/notifications/email` | Core gửi `{ template, recipient, data }`. `verify_email` nhận `fullName`, `verificationUrl`. `ticket` nhận `bookingCode`, thông tin suất và `tickets: [{ seatLabel, qrToken }]`. Trả `202` với `notificationId`, `status` sau khi lưu yêu cầu. Notification tạo QR, gửi qua SMTP và thử lại khi gửi lỗi. |

- Các route `/api/internal/*` kiểm tra API key và token Ed25519 hạn 60 giây với `aud` là service nhận và `scope` theo thao tác. Ví dụ `payments:create`, `payments:refund`, `email:verification`, `email:ticket`. Khóa, API key và SMTP credential lấy từ cấu hình môi trường.
- Webhook dùng `X-Webhook-Timestamp` (Unix giây) và `X-Webhook-Signature` (HMAC-SHA256 dạng hex trên timestamp, dấu chấm và raw body). Xác minh trên raw body và từ chối nếu lệch quá 5 phút. Dùng khóa duy nhất theo `eventId` để áp dụng trạng thái trong cùng transaction. Payment giữ nguyên `eventId` và payload khi thử gửi lại, ký lại với thời điểm gửi mới. ID cũ đi kèm payload khác trả `409 IDEMPOTENCY_CONFLICT`. Nếu giao dịch đã xác nhận đúng đơn, sự kiện thành công khác cho cùng giao dịch trả `204` và giữ vé hiện tại. Khi core chưa lưu quyết định vì lỗi tạm thời, trả 5xx để Payment thử lại.
- Khi mở lại trang từ Payment, SPA khôi phục trạng thái qua chi tiết đơn của customer hoặc tra cứu guest. Nếu mất dữ liệu trong phiên, khách nhập lại mã đặt chỗ và email. Hiển thị mã đặt chỗ trước khi chuyển sang Payment.

## Các lỗi cần xử lý ở frontend

| HTTP | Code | Trường hợp |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Sai schema, thiếu trường, query ngoài danh sách hoặc ghế trùng trong request. |
| 401 | `UNAUTHORIZED`, `INVALID_WEBHOOK_SIGNATURE` | Thiếu/sai thông tin xác thực bắt buộc, hoặc chữ ký/timestamp webhook không hợp lệ. |
| 403 | `FORBIDDEN` | Đã đăng nhập nhưng vai trò không có quyền dùng chức năng. |
| 404 | `NOT_FOUND` | Tài nguyên không có, ngoài phạm vi sở hữu/rạp, mã và email không khớp hoặc QR không thuộc suất đã chọn. |
| 409 | `SHOWTIME_NOT_BOOKABLE`, `SEAT_UNAVAILABLE`, `HOLD_EXPIRED`, `INVALID_HOLD_STATE` | Suất ngừng bán, ghế vừa bị chiếm, hold hết hạn hoặc hold đã chuyển thành đơn. |
| 409 | `PAYMENT_WINDOW_CLOSED`, `CANCELLATION_NOT_ALLOWED`, `TICKET_ALREADY_CHECKED_IN`, `TICKET_NOT_VALID` | Hết cửa sổ thanh toán, quá hạn hủy, vé đã soát hoặc không còn hiệu lực. |
| 409 | `PRICE_RULE_MISSING`, `IDEMPOTENCY_CONFLICT` | Suất thiếu giá chốt hoặc dùng lại khóa với dữ liệu khác. |
| 422 | `ORPHAN_SEAT` | Lựa chọn vi phạm quy tắc ghế lẻ sau khi đối chiếu sơ đồ và ghế đang trống. |
| 413/429/500/503 | `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE` | Giới hạn body/tần suất hoặc lỗi xử lý, lỗi phụ thuộc. Che thông tin nội bộ. |

## Điểm cần xác nhận trong PR

| Bên review | Nội dung |
| --- | --- |
| TV1 | Nhánh auth hiện cấp `req.user.id` và `req.cinemaScope`; TV2 đang đọc `req.auth.userId`. Chốt một giao diện giữa các module. Auth tùy chọn coi request thiếu Bearer token là guest và từ chối Bearer token không hợp lệ. Chốt Notification gửi email xác thực, role check-in, phạm vi rạp và cách lấy danh tính trong checkout. |
| TV2 | Chốt `getBookableShowtime({ showtimeId, trx, now })`, thời điểm lấy giờ server sau khi khóa, thứ tự khóa suất trước hold/đơn, hợp đồng sơ đồ tĩnh và điều kiện mở bán có đầy đủ giá snapshot. B5 đã cung cấp helper và API sơ đồ tĩnh. TV3 sẽ nối helper trong D5. |
| TV3 và nhóm | Xác nhận các giá trị đề xuất: hold 10 phút, tối đa 8 đơn vị, quota chống giữ ảo, tra cứu/hủy bằng mã ngẫu nhiên và email, hủy trước 60 phút, hoàn tiền giả lập khi hủy hoặc khi thanh toán thành công đến muộn. Chốt quy tắc xác định ghế lẻ và thời điểm mở cửa soát vé. |

D1 ghép OpenAPI B3/B4 vào tài liệu chung và thiết lập Swagger UI/Redocly. Khi triển khai D2–D7, khai báo schema, ví dụ và mã lỗi cùng PR thay đổi API. D8–D10 dùng hợp đồng đã review để nối UI và Playwright cho luồng đặt vé customer/guest.
