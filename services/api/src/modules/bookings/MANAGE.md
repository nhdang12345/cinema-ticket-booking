# D7 · Tra cứu, hủy đơn và soát vé

Phần này lo những việc xảy ra **sau khi đã có đơn**: khách xem lại đơn, hủy đơn; nhân viên rạp xem danh sách và soát vé ở cửa.

> **Đề xuất, nhóm chưa chốt:** mốc hủy trước 60 phút và cửa sổ soát vé mở trước 60 phút.

## Ai làm được gì

Path tương đối với `/api`. Mọi route đều đặt `Cache-Control: no-store`.

| Method | Path | Khách vãng lai | customer | staff | manager | admin |
| --- | --- | :---: | :---: | :---: | :---: | :---: |
| POST | `/bookings/lookup` | Có | Có | Có | Có | Có |
| POST | `/bookings/cancel` | Có (1) | Có (1) | Có (1) | Có (1) | Có (1) |
| GET | `/me/bookings`, `/me/bookings/:id` | 401 | Đơn của mình | 403 | 403 | 403 |
| POST | `/me/bookings/:id/cancel` | 401 | Đơn của mình | 403 | 403 | 403 |
| GET | `/admin/bookings` | 401 | 403 | 403 | Rạp mình | Tất cả |
| GET | `/admin/check-in/showtimes` | 401 | 403 | Rạp mình | Rạp mình | Tất cả |
| GET | `/admin/showtimes/:id/attendees` | 401 | 403 | Rạp mình | Rạp mình | Tất cả |
| POST | `/admin/showtimes/:id/check-ins` | 401 | 403 | Rạp mình | Rạp mình | Tất cả |

(1) Hai route này không xét đăng nhập, chỉ cần đúng **mã đơn + email**. Route hủy chỉ nhận đơn đặt **không** đăng nhập; đơn của tài khoản phải hủy ở `/me/bookings/:id/cancel`.

- Suất của rạp khác và đơn của người khác trả **404**, không phải 403, để không lộ là dữ liệu đó có tồn tại.
- Tra cứu sai mã hay sai email đều nhận **cùng một** lỗi 404, nên không dò được mã nào có thật.
- Kết quả tra cứu không có họ tên và số điện thoại; email được che, ví dụ `k***@example.com`.

## Trạng thái đơn

```text
                     thanh toán xong
 pending_payment ───────────────────────► confirmed
   │   │   │                                  │
   │   │   └─ thất bại ─► payment_failed      │
   │   └───── quá hạn ──► expired             │
   │                                          │
   └── hủy ───────────► cancelled ◄── hủy ────┘
```

Đơn chờ thanh toán đã quá hạn được coi là `expired` **ngay**, kể cả khi job nền chưa kịp cập nhật CSDL. Bộ lọc `status` cũng theo quy tắc này.

## Quy tắc hủy

| Tình trạng đơn | Hủy được? | Kết quả |
| --- | --- | --- |
| Chờ thanh toán, còn hạn | Có | `cancelled`, ghế trống lại |
| Đã xác nhận, còn từ 60 phút trở lên, chưa vé nào được soát | Có | `cancelled`, vé thành `void`, ghế trống lại, `refundStatus: pending` |
| Đã xác nhận, còn dưới 60 phút | Không | 409 |
| Có ít nhất một vé đã soát | Không | 409 |
| Đã quá hạn hoặc thanh toán thất bại | Không | 409 |
| Đã hủy từ trước | 200 | Trả lại trạng thái hiện tại, không làm gì thêm |

Đúng 60 phút trước giờ chiếu vẫn hủy được. Khi cần hoàn tiền, D7 chỉ ghi việc `refund` vào bảng `booking_jobs`; worker của D6 mới gọi Payment.

```text
khóa đơn → đọc giờ → được hủy? ──không──► 409 CANCELLATION_NOT_ALLOWED
                         │
                        có
                         ▼
   đơn: cancelled → vé: void → nhả ghế → đã thu tiền? → ghi việc refund
   └────────────── cùng một transaction: được cả hoặc không gì cả ─────┘
```

## Quy tắc soát vé

```text
        11:00            12:00                    14:00
 ─────────┬────────────────┬────────────────────────┬─────────►
          │  startsAt - 60 │ startsAt               │ endsAt
  409     │◄────────── soát được ──────────────────►│  409
          (tính cả 11:00)                  (không tính 14:00)
```

| Tình huống | Kết quả |
| --- | --- |
| Vé `issued`, đơn `confirmed`, trong giờ | 200, vé thành `checked_in` |
| Vé đã soát rồi | 409 `TICKET_ALREADY_CHECKED_IN` |
| Vé `void`, đơn không còn `confirmed` hoặc ngoài giờ | 409 `TICKET_NOT_VALID` |
| Mã QR lạ, vé của suất khác, suất ngoài phạm vi rạp | 404 `NOT_FOUND` |

CSDL chỉ lưu hash của mã QR. `GET /admin/check-in/showtimes` liệt kê các suất đang trong khung giờ trên (tối đa 100) để nhân viên chọn.

## Hai việc xảy ra cùng lúc

Hủy, soát vé và webhook thanh toán đều **khóa hàng đơn trước**, rồi mới đọc trạng thái và giờ. Vì vậy chúng phải xếp hàng, và người đến sau thấy kết quả của người đến trước:

| Đến trước | Đến sau | Kết quả của người đến sau |
| --- | --- | --- |
| Hủy | Soát vé | 409 `TICKET_NOT_VALID` |
| Soát vé | Hủy | 409 `CANCELLATION_NOT_ALLOWED` |
| Soát vé | Soát cùng vé | 409 `TICKET_ALREADY_CHECKED_IN` |
| Hủy | Hủy | 200, cùng kết quả, chỉ một lần hoàn tiền |

Thứ tự khóa: đơn → `seat_holds` → `seat_hold_seats`.

## Danh sách

| Route | Bộ lọc | Thứ tự |
| --- | --- | --- |
| `/me/bookings` | `status` | `sort=createdAt:desc` (mặc định) hoặc `createdAt:asc`, trùng giờ thì theo `id` |
| `/admin/bookings` | `status`, `showtimeId`, `cinemaId` | Như trên |
| `/admin/showtimes/:id/attendees` | `status` = `issued` hoặc `checked_in` | Hàng ghế rồi cột ghế; không có vé `void` |

Cả ba nhận `page` (mặc định 1) và `pageSize` (mặc định 20, tối đa 100). Manager lọc `cinemaId` của rạp khác nhận 404; lọc `showtimeId` của rạp khác nhận danh sách rỗng.

## Lỗi

| HTTP | Mã | Khi nào |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Sai ID, query hoặc body |
| 401 | `UNAUTHORIZED` | Thiếu JWT hoặc JWT sai |
| 403 | `FORBIDDEN` | Sai vai trò, hoặc staff/manager chưa được gán rạp |
| 404 | `NOT_FOUND` | Không có, không phải của bạn hoặc ngoài phạm vi rạp |
| 409 | `CANCELLATION_NOT_ALLOWED` | Xem quy tắc hủy |
| 409 | `TICKET_ALREADY_CHECKED_IN`, `TICKET_NOT_VALID` | Xem quy tắc soát vé |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá lớn |
| 429 | `RATE_LIMITED` | Gửi quá nhiều request |

Tra cứu và hủy bằng mã đơn dùng chung một hạn mức (`BOOKING_LOOKUP_RATE_LIMIT_MAX`) để chống dò mã. Soát vé có hạn mức riêng (`BOOKING_CHECK_IN_RATE_LIMIT_MAX`).

## Code và kiểm tra

| File | Nội dung |
| --- | --- |
| [manage-router.js](./manage-router.js) | Route, quyền, kiểm tra đầu vào |
| [manage-service.js](./manage-service.js) | Nghiệp vụ và truy vấn |
| [manage-openapi.js](./manage-openapi.js) | Đặc tả OpenAPI |

Từ `services/api`:

```powershell
npx.cmd vitest run test/bookings-manage.test.js test/bookings-manage-openapi.test.js
```

Test với dữ liệu thật cần PostgreSQL và `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test`:

```powershell
npx.cmd vitest run --config vitest.db.config.js test/database/bookings-manage.test.js
```
