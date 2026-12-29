# Thiết kế CSDL TV2

`cinema_core` chứa catalog và suất chiếu của TV2, auth của TV1, giữ ghế và đặt vé của TV3. TV3 phụ trách hai CSDL `cinema_payment` và `cinema_notification`. Các ERD dưới đây theo migration hiện hành của [Core](../../services/api/migrations), [Payment](../../services/payment/migrations) và [Notification](../../services/notification/migrations). Mỗi service quản lý khóa ngoại trong CSDL của mình và trao đổi ID qua API hoặc webhook.

## Core · Catalog và suất chiếu

```mermaid
erDiagram
    cinemas ||--o{ rooms : contains
    rooms ||--o{ seats : contains
    rooms ||--o{ room_formats : supports
    room_formats ||--o{ showtimes : hosts
    movies ||--o{ showtimes : screens
    movies ||--o{ movie_genres : has
    genres ||--o{ movie_genres : classifies
    cinemas ||--o{ price_rules : sets
    showtimes ||--o{ showtime_prices : freezes
```

`room_formats` và `movie_genres` chuẩn hóa các quan hệ đa trị. Rạp của suất suy từ phòng, sức chứa suy từ loại ghế. Giờ kết thúc và giá chốt lưu riêng theo lịch đã xếp.

### Khóa và ràng buộc catalog

Các bảng có cột `id` dùng UUID làm PK, kèm `created_at` và `updated_at`. Các bảng liên kết có PK ghép như bên dưới. FK catalog dùng `RESTRICT` khi sửa/xóa khóa. `is_active` mặc định `true`, trạng thái suất mặc định `draft`. Chỉ `trailer_url` nhận NULL trong catalog. Tiền là số nguyên dương VND, thời điểm dùng `timestamptz`, ngày phát hành dùng `date`.

| Bảng | Dữ liệu chính và khóa |
| --- | --- |
| `cinemas` | Tên, thành phố, địa chỉ, active |
| `rooms` | FK rạp, tên, active. UNIQUE rạp + tên |
| `room_formats` | PK ghép phòng + định dạng |
| `seats` | FK phòng, nhãn, hàng, cột, loại. UNIQUE phòng + nhãn và phòng + hàng + cột |
| `genres` | Tên duy nhất |
| `movies` | Tên, mô tả, thời lượng dương, ngày phát hành, URL poster/trailer, active |
| `movie_genres` | PK ghép phim + thể loại |
| `price_rules` | FK rạp, định dạng, loại ghế, tiền, active. UNIQUE rạp + định dạng + loại ghế |
| `combos` | Tên, mô tả, URL ảnh, giá, active |
| `showtimes` | FK phim và FK ghép phòng + định dạng, thời gian bắt đầu/kết thúc, trạng thái |
| `showtime_prices` | PK ghép suất + loại ghế, đơn giá chốt |

Seed người dùng và đặt vé chạy sau khi đã có dữ liệu catalog được tham chiếu.

## Core · Tài khoản và token

```mermaid
erDiagram
    cinemas o|--o{ users : scopes
    users ||--o{ refresh_tokens : owns
    refresh_tokens o|--o{ refresh_tokens : replaces
    users ||--o{ email_verifications : verifies
    users ||--o{ password_resets : resets
```

| Bảng | Khóa và ràng buộc |
| --- | --- |
| `users` | UUID `id` là PK; `LOWER(email)` là duy nhất. `cinema_id` là FK tùy chọn tới `cinemas`, bắt buộc với `staff` và `manager`. Vai trò lưu trong `role`. |
| `refresh_tokens` | UUID `id` là PK; `user_id` là FK tới `users`, xóa cascade. `token_hash` duy nhất; `family_id` có index để thu hồi theo họ. `replaced_by_id` là FK tự tham chiếu tùy chọn, dùng khi xoay vòng. |
| `email_verifications`, `password_resets` | Mỗi bảng có UUID `id` là PK, `user_id` là FK tới `users` xóa cascade và `token_hash` duy nhất. Lưu thời hạn, thời điểm dùng và thu hồi. |

Access JWT và token gọi giữa các service được phát khi chạy. Token giữ ghế và vé lưu hash ở bảng nghiệp vụ bên dưới, còn Payment lưu token checkout theo phiên.

## Core · Giữ ghế, đặt vé và vé điện tử

```mermaid
erDiagram
    showtimes ||--o{ seat_holds : reserves
    users o|--o{ seat_holds : owns
    seat_holds ||--o{ seat_hold_seats : contains
    seats ||--o{ seat_hold_seats : claims
    seat_holds ||--o| bookings : converts_to
    users o|--o{ bookings : places
    bookings ||--o{ booking_seats : includes
    seats ||--o{ booking_seats : snapshots
    bookings ||--o{ booking_combos : includes
    combos ||--o{ booking_combos : snapshots
    booking_seats ||--o| tickets : issues
    users o|--o{ tickets : checks_in
    bookings ||--o{ booking_jobs : schedules
    payment_webhook_events {
        uuid event_id PK
        jsonb payload
        timestamptz received_at
    }
```

| Bảng | Khóa và ràng buộc |
| --- | --- |
| `seat_holds` | `id` PK, `showtime_id` FK tới `showtimes`, `user_id` FK tùy chọn tới `users`. `token_hash` duy nhất. UNIQUE `(id, showtime_id)` và `(user_id, idempotency_key)` với `NULLS NOT DISTINCT`. Lưu trạng thái và hạn giữ. |
| `seat_hold_seats` | PK `(hold_id, seat_id)`, FK `(hold_id, showtime_id)` tới `seat_holds(id, showtime_id)`, `seat_id` tới `seats`. UNIQUE `(showtime_id, seat_id)` khi `is_active`, giúp chặn hai lượt giữ cùng ghế. |
| `bookings` | `id` PK, `booking_code` và `hold_id` duy nhất. FK `(hold_id, showtime_id)` tới `seat_holds(id, showtime_id)` giữ đúng suất của lượt giữ. `user_id` nullable cho khách vãng lai. `payment_id` nullable và duy nhất. Lưu trạng thái đặt vé, hoàn tiền và tổng tiền. |
| `booking_seats` | PK `(booking_id, seat_id)` đồng thời tham chiếu `bookings` và `seats`. Lưu snapshot nhãn, loại ghế, đơn giá. |
| `booking_combos` | PK `(booking_id, combo_id)` đồng thời tham chiếu `bookings` và `combos`. Lưu snapshot tên, đơn giá và số lượng. |
| `tickets` | `id` PK, cặp `(booking_id, seat_id)` duy nhất và là FK tới `booking_seats`, `qr_token_hash` duy nhất. `checked_in_by` là FK tùy chọn tới `users`. |
| `booking_jobs` | PK `(booking_id, kind)`, FK tới `bookings`, một job mỗi loại `ticket_email` hoặc `refund` trên một đơn. Lưu số lần chạy, lịch thử tiếp và thời điểm hoàn tất. |
| `payment_webhook_events` | `event_id` PK để ghi nhận webhook một lần, kèm payload và thời điểm nhận. |

## Payment và Notification

### `cinema_payment`

```mermaid
erDiagram
    payment_sessions ||--o| payment_events : emits
    payment_sessions {
        uuid id PK
        uuid booking_id UK
        string idempotency_key UK
        string checkout_token UK
        integer amount
        string currency
        string status
        timestamptz expires_at
        timestamptz finished_at
        timestamptz refunded_at
        string refund_reason
    }
    payment_events {
        uuid id PK
        uuid payment_id FK, UK
        jsonb payload
        integer attempts
        timestamptz created_at
        timestamptz next_attempt_at
        timestamptz delivered_at
    }
```

Mỗi đơn có tối đa một phiên thanh toán và mỗi phiên có tối đa một sự kiện kết thúc. Retry webhook cập nhật lần thử và lịch gửi trên cùng sự kiện. Hoàn tiền cập nhật `refunded_at` và `refund_reason` của phiên đã thành công.

### `cinema_notification`

```mermaid
erDiagram
    email_jobs {
        uuid id PK
        string idempotency_key UK
        string payload_hash
        jsonb payload
        string status
        integer attempts
        timestamptz next_attempt_at
        timestamptz created_at
    }
```

`email_jobs` lưu yêu cầu gửi email xác thực, đặt lại mật khẩu và vé QR. Mỗi lần thử cập nhật `attempts`, `status` và `next_attempt_at` của cùng job. `idempotency_key` và `payload_hash` giúp đối chiếu yêu cầu gửi lại.

### Liên kết qua API và webhook

| Nguồn | Đích | Trao đổi |
| --- | --- | --- |
| Core `bookings.id` | Payment `payment_sessions.booking_id` | Core truyền ID đơn khi tạo phiên và lưu ID phiên trả về trong `bookings.payment_id`. |
| Payment `payment_events.id` | Core `payment_webhook_events.event_id` | Webhook dùng ID sự kiện để Core xử lý lặp an toàn. |
| Core auth và `booking_jobs` | Notification `email_jobs` | Gửi nội dung và khóa idempotency qua API. Email vé đi qua job `ticket_email`, hoàn tiền đi qua job `refund` tới Payment. |

Xem [API và trách nhiệm tích hợp](api.md#phối-hợp) và [hướng dẫn chạy migration, seed và test](runbook.md).

## Lịch và transaction

B3 khóa phòng khi sửa/xóa và thay sơ đồ. B4 khóa phim khi sửa/xóa, chặn thay thời lượng nếu còn suất chưa hoàn thành và chặn tắt phim có suất `on_sale` hoặc `started`. Giữ ghế và đặt vé dùng helper kiểm tra suất B5, còn đặt vé dùng thêm helper combo B4. Hai helper giữ khóa chia sẻ đến khi transaction của caller kết thúc. Bộ test PostgreSQL kiểm tra lịch, snapshot, rollback và cạnh tranh khóa.

- Một suất chiếm phòng trong `[starts_at, ends_at + 15 phút)`. Hai khoảng chạm biên được phép. Với suất mới, có trùng khi `old_start < new_end + 15 phút` và `old_end + 15 phút > new_start`.
- Các thao tác đổi lịch, thay sơ đồ hoặc mở bán khóa hàng phòng trước. Khi chuyển phòng, khóa theo thứ tự ID rồi khóa và đọc lại suất trước khi ghi. Khi kiểm tra active hay thời lượng phim, giữ khóa chia sẻ trên dữ liệu cha tương ứng. Kiểm tra thời hạn bán bằng thời gian server sau khi lấy khóa.
- Tạo và sửa lịch ở trạng thái draft. Mở bán cần tài nguyên còn hoạt động, giờ bắt đầu trong tương lai, sơ đồ có ghế, lịch hợp lệ và đủ giá. Ghi `showtime_prices` cùng transaction chuyển sang `on_sale`.
- Giá theo rạp × định dạng × loại ghế. Ghế đôi là một đơn vị bán với sức chứa 2 và đơn giá cho cả cặp. TV3 dùng giá đã chốt theo suất và lưu đơn giá combo tại lúc đặt.
- Khi B5 đọc active/thời lượng phim hoặc bảng giá để ghi lịch/snapshot, giữ khóa chia sẻ trên phim/các rule được dùng đến hết transaction. B4 sửa/xóa rule không cập nhật `showtime_prices`; cập nhật phim completed không sửa giờ kết thúc lịch cũ. Helper `getActiveCombos` khóa các combo theo ID tăng dần; TV3 ghi snapshot đơn trước khi thả khóa.
- Giữ ID ghế sau khi phòng từng mở bán. Suất đã mở bán giữ lịch và giá. Job chạy khi khởi động và mỗi 30 giây để chuyển `on_sale → started → completed` theo giờ bắt đầu/kết thúc, kể cả khi phải bắt kịp nhiều bước. Dừng job khi shutdown. Booking kiểm tra cả trạng thái lẫn thời hạn bán.
- B5 đọc lại suất sau khi khóa phòng cũ/mới. Nếu phòng đã bị request khác thay đổi trong lúc chờ, trả 409 `RESOURCE_IN_USE` thay vì lấy thêm khóa trái thứ tự. Mở bán giữ khóa chia sẻ rule giá theo ID tăng dần và lấy `clock_timestamp()` sau khi đợi khóa; snapshot và status được ghi cùng transaction.
- Helper booking chỉ khóa chia sẻ hàng suất, không lấy khóa phòng sau đó. `now` tùy chọn là callback cho test; production lấy giờ PostgreSQL sau khóa. TV3 kiểm tra lại giờ sau các lần chờ khóa hold/đơn trước khi ghi quyết định. Job dùng `SKIP LOCKED`, bỏ qua suất đang được transaction khác giữ và bắt kịp ở lượt sau.

## Index và đo hiệu năng

B1 dùng 16 index từ PK/UNIQUE và 5 B-tree cho đường truy vấn chính.

| Bảng | Cột |
| --- | --- |
| `showtimes` | `(room_id, starts_at, id)`, `(movie_id, starts_at, id)`, `(status, starts_at, id)` |
| `movie_genres` | `(genre_id, movie_id)` |
| `movies` | `(release_date DESC, id ASC)` |

Seed có 500 suất và 480 đơn vị ghế. Ưu tiên đo danh sách phim/suất, kiểm tra trùng lịch, đọc sơ đồ và tra giá. So sánh `EXPLAIN (ANALYZE, BUFFERS)` trước/sau với cùng dữ liệu. Dùng JOIN hoặc batch để tránh N+1, và `EXISTS` khi lọc phim theo suất để tránh đếm trùng.

Công cụ B7 lấy SQL thực tế từ router/service, đo HTTP và EXPLAIN trong schema tạm của `cinema_test`; kiểm tra số query theo pageSize và timeout PostgreSQL thật. Kết quả local 11/12/2026 giữ nguyên 21 index B1: các truy vấn lọc dùng index hiện có, count diện rộng chọn Seq Scan và API danh sách vẫn dưới mục tiêu 200 ms trong hai quy mô đã đo. Không thêm migration B7. [Phương pháp, số đo và giới hạn](performance.md).
