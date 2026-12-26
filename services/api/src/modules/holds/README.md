# D5 · Giữ ghế

Khi khách chọn ghế, hệ thống **giữ tạm** ghế đó trong lúc khách thanh toán, để hai người không mua cùng một ghế.

> **Đề xuất, nhóm chưa chốt:** thời hạn 10 phút, tối đa 8 đơn vị ghế mỗi lượt (ghế đôi tính là một), các hạn mức và quy tắc ghế lẻ.

## Vòng đời một lượt giữ

```text
 POST /showtimes/:id/holds
            │
            ▼
      ┌──────────┐  DELETE /holds/:id   ┌──────────┐
      │  active  │ ───────────────────► │ released │  ghế trống lại
      └──────────┘                      └──────────┘
        │      │
        │      └─ quá expires_at ─► hết hạn: ghế trống lại ngay,
        │                           status vẫn là active
        │ D6 tạo đơn
        ▼
      ┌───────────┐ thanh toán xong    ┌─────────────────────────────┐
      │ converted │ ─────────────────► │ converted, expires_at NULL  │  ghế đã bán
      └───────────┘                    └─────────────────────────────┘
        │
        └─ hủy, thất bại hoặc quá hạn ─► ghế trống lại
```

Không cần job dọn dẹp: mỗi lần đọc, hệ thống so `expires_at` với giờ hiện tại. Đúng thời điểm `expires_at` là đã hết hạn.

| Trạng thái ghế API trả | Điều kiện (lượt chiếm có `is_active = true`) |
| --- | --- |
| `held` | `expires_at` còn ở tương lai |
| `booked` | `expires_at` là NULL |
| `available` | Các trường hợp còn lại |

## Endpoint

Path tương đối với `/api`. Response có nội dung thành công dạng `{ data: ... }`; các route đặt `Cache-Control: no-store`.

| Method | Path | Ai gọi được | Cần gửi | Kết quả |
| --- | --- | --- | --- | --- |
| GET | `/showtimes/:id/seat-availability` | Mọi người | Không cần gì thêm | 200, trạng thái từng ghế, cùng thứ tự `seat-map` |
| POST | `/showtimes/:id/holds` | Khách vãng lai, customer | Header `Idempotency-Key` (UUID), body `{ "seatIds": [...] }` | 201, gồm `holdId`, `holdToken`, `expiresAt` |
| DELETE | `/holds/:id` | Chủ lượt giữ | Header `X-Hold-Token` | 204, gọi lại vẫn 204 |

- **Đăng nhập là tùy chọn.** Không gửi `Authorization` là khách vãng lai. Đã gửi thì JWT phải hợp lệ, nếu không sẽ nhận 401.
- **`Idempotency-Key`** giúp gửi lại an toàn khi mất mạng. Cùng key, cùng suất, cùng nhóm ghế thì nhận lại đúng kết quả đầu, kể cả khi lượt giữ đó đã hết hạn hoặc đã nhả. Mỗi lần chọn ghế mới cần một key mới.
- **`holdToken`** là chìa khóa của lượt giữ. CSDL chỉ lưu hash. Người đăng nhập cần cả token và đúng tài khoản để nhả ghế.
- Giữ được **tất cả** ghế đã chọn, hoặc không ghế nào.

## Lỗi

| HTTP | Mã | Khi nào |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` | Sai ID, body hoặc query; thiếu/sai `Idempotency-Key` |
| 401 | `UNAUTHORIZED` | JWT sai; khi giữ ghế, tài khoản đã bị xóa hoặc bị khóa; khi nhả ghế, thiếu hoặc sai định dạng `X-Hold-Token` |
| 403 | `FORBIDDEN` | Role khác customer giữ ghế |
| 404 | `NOT_FOUND` | Không có suất/lượt giữ, ghế không thuộc phòng, sai token hoặc sai chủ |
| 409 | `SEAT_UNAVAILABLE` | Ít nhất một ghế đã bị giữ hoặc bán |
| 409 | `SHOWTIME_NOT_BOOKABLE`, `PRICE_RULE_MISSING` | Suất không nhận đặt vé hoặc thiếu giá |
| 409 | `IDEMPOTENCY_CONFLICT` | Key đã dùng cho suất hoặc nhóm ghế khác |
| 409 | `INVALID_HOLD_STATE` | Nhả lượt giữ đã chuyển thành đơn |
| 413 | `PAYLOAD_TOO_LARGE` | Body quá lớn |
| 422 | `ORPHAN_SEAT` | Lựa chọn để lại ghế lẻ |
| 429 | `RATE_LIMITED` | Gửi quá nhiều request hoặc đang có quá nhiều lượt giữ còn hạn |

## Quy tắc ghế lẻ

Ghế lẻ là một ghế trống bị kẹt một mình, rất khó bán. Ký hiệu: `.` trống, `X` đang chọn, `#` đã giữ/bán.

| Hình | Kết quả | Vì sao |
| --- | --- | --- |
| `..X..` | Được | Mỗi bên còn hai ghế |
| `...XX` | Được | Còn ba ghế liền nhau |
| `.X..` | Từ chối | Ghế đầu bị kẹt một mình |
| `.X.` | Từ chối | Hai bên đều kẹt; nên chọn `X..` hoặc `..X` |
| `X.` | Được | Đoạn chỉ còn dư một ghế, chọn cách nào cũng vậy |
| `#.X#` | Được | Như trên, trong đoạn hai ghế nằm giữa các ghế đã bán |

Quy tắc xét từng đoạn ghế trống liền nhau trong một hàng. Lối đi, ghế đã giữ/bán và ghế đôi đều ngắt đoạn. Ghế đôi bán nguyên cặp nên không bao giờ là ghế lẻ. Code: [orphan.js](./orphan.js).

## Thứ tự khóa

Khóa bắt các request chạm cùng dữ liệu phải xếp hàng. Lấy khóa theo thứ tự cố định để tránh hai bên chờ nhau mãi (deadlock).

```text
POST:   1. Idempotency-Key  →  2. người dùng hoặc IP  →  3. suất (FOR SHARE)
        →  4. mọi ghế của các hàng được chọn, theo id (FOR NO KEY UPDATE)
        →  đọc lại giờ, kiểm tra ghế  →  5. lượt chiếm cũ đã hết hạn, theo seat_id  →  ghi

DELETE: 1. seat_holds (FOR UPDATE)  →  2. seat_hold_seats, theo seat_id
```

Khóa cả hàng ghế để hai người chọn gần nhau cùng lúc không cùng tạo ra ghế lẻ. Index duy nhất `seat_hold_seats_claim_idx` là chốt chặn cuối: mỗi cặp suất–ghế chỉ có một lượt chiếm `is_active`.

## Cấu hình

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `SEAT_HOLD_MINUTES` | `10` | Số phút giữ ghế |
| `SEAT_HOLD_MAX_ACTIVE_PER_USER` | `3` | Số lượt còn hạn tối đa mỗi tài khoản |
| `SEAT_HOLD_MAX_ACTIVE_PER_IP` | `5` | Số lượt còn hạn tối đa của khách vãng lai mỗi IP |
| `SEAT_HOLD_RATE_LIMIT_WINDOW_MS` | `900000` | Khoảng thời gian đếm request giữ ghế (15 phút) |
| `SEAT_HOLD_RATE_LIMIT_MAX` | `30` | Số request giữ ghế tối đa trong khoảng đó |

## Bàn giao D6

| Bước | `status` | `expires_at` | `is_active` của các ghế |
| --- | --- | --- | --- |
| Tạo đơn, chờ thanh toán | `converted` | Giữ nguyên | `true` |
| Xác nhận đơn | `converted` | `NULL` (ghế thành `booked`) | `true` |
| Hủy hoặc thất bại | `converted` | Giữ nguyên | `false` |

**Tạo đơn**, tất cả trong một transaction:

1. Khóa suất bằng `getBookableShowtime({ showtimeId, trx })`, trước dữ liệu giữ ghế.
2. Khóa hàng `seat_holds` bằng `FOR UPDATE`, kiểm tra đúng chủ và đúng token.
3. Đọc giờ **sau khi có khóa**; chỉ tiếp tục nếu `status = 'active'` và `expires_at` còn ở tương lai.
4. Ghi đơn, đặt `status = 'converted'`, giữ nguyên `expires_at`.

**Xác nhận đơn:** trong một transaction, khóa lại hàng `seat_holds`, khóa các hàng `seat_hold_seats` theo `seat_id`, đọc giờ **sau khi có khóa**, và chỉ đặt `expires_at = NULL` nếu `expires_at` vẫn còn ở tương lai.

> **Thanh toán về muộn:** trong lúc chờ, `expires_at` vẫn chạy. Quá hạn thì người khác giữ được ghế, và lượt chiếm cũ bị đổi thành `is_active = false`. Vì vậy không được xác nhận đơn đã quá hạn, và D6 nên kiểm tra thêm **mọi** ghế của lượt giữ vẫn `is_active = true`. Nếu bỏ qua, đơn được xác nhận nhưng không còn ghế. Cách xử lý đơn đó (ví dụ hủy và hoàn tiền) do D6 quyết định.

**Hủy hoặc thất bại:** khóa như trên, đặt `is_active = false` cho mọi ghế của lượt giữ.

Trên `seat_holds`, D6 chỉ đổi `expires_at` và `status`. **Không bao giờ sửa `initial_expires_at`:** đó là hạn ban đầu, giúp gửi lại `Idempotency-Key` vẫn nhận đúng kết quả đầu.

## Kiểm tra

Từ `services/api`:

```powershell
npx.cmd vitest run test/holds.test.js test/holds-orphan.test.js test/holds-openapi.test.js
```

Test giữ ghế đồng thời cần PostgreSQL và `DATABASE_URL_TEST` trỏ tới CSDL `cinema_test`:

```powershell
npx.cmd vitest run --config vitest.db.config.js test/database/holds.test.js
```
