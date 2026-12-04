# Thiết kế CSDL TV2

`cinema_core` chứa catalog TV2, auth TV1 và booking TV3. TV3 sở hữu schema `cinema_payment` và `cinema_notification`. Giữa các service, trao đổi ID qua API. Các FK trong core được thêm sau khi bảng cha có migration.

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
    cinemas o|--o{ users : scopes
    users o|--o{ bookings : places
    showtimes ||--o{ bookings : receives
    bookings ||--o{ booking_seats : includes
    seats ||--o{ booking_seats : identifies
    bookings ||--o{ booking_combos : includes
    combos ||--o{ booking_combos : identifies
```

`room_formats` và `movie_genres` chuẩn hóa các quan hệ đa trị. Rạp của suất suy từ phòng, sức chứa suy từ loại ghế. Giờ kết thúc và giá chốt lưu riêng vì thuộc lịch đã xếp. TV1/TV3 xác nhận các liên kết ngoài catalog, trong đó booking của khách vãng lai có thể thiếu user.

## Schema catalog

Các bảng có `id` dùng UUID, kèm `created_at` và `updated_at`. FK dùng `RESTRICT` khi sửa/xóa khóa. `is_active` mặc định `true`, trạng thái suất mặc định `draft`. Chỉ `trailer_url` nhận NULL. Tiền là số nguyên dương VND, thời điểm dùng `timestamptz`, ngày phát hành dùng `date`.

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

Thứ tự migration là danh mục gốc → phòng và quan hệ → định dạng phòng và ghế → suất → giá chốt. Seed auth/booking chạy sau các bảng catalog được tham chiếu.

Trong phác thảo cho TV3, `cinema_payment` có giao dịch và các lần gửi webhook. `cinema_notification` có yêu cầu gửi và các lần thử gửi. Hai service dùng ID đơn từ core qua API. Thiết kế chi tiết thuộc TV3.

## Lịch và transaction

- Một suất chiếm phòng trong `[starts_at, ends_at + 15 phút)`. Hai khoảng chạm biên được phép. Với suất mới, có trùng khi `old_start < new_end + 15 phút` và `old_end + 15 phút > new_start`.
- Các thao tác đổi lịch, thay sơ đồ hoặc mở bán khóa hàng phòng trước. Khi chuyển phòng, khóa theo thứ tự ID rồi khóa và đọc lại suất trước khi ghi. Khi kiểm tra active hay thời lượng phim, giữ khóa chia sẻ trên dữ liệu cha tương ứng. Kiểm tra thời hạn bán bằng thời gian server sau khi lấy khóa.
- Tạo và sửa lịch ở trạng thái draft. Mở bán cần tài nguyên còn hoạt động, giờ bắt đầu trong tương lai, sơ đồ có ghế, lịch hợp lệ và đủ giá. Ghi `showtime_prices` cùng transaction chuyển sang `on_sale`.
- Giá theo rạp × định dạng × loại ghế. Ghế đôi là một đơn vị bán với sức chứa 2 và đơn giá cho cả cặp. TV3 dùng giá đã chốt theo suất và lưu đơn giá combo tại lúc đặt.
- Giữ ID ghế sau khi phòng từng mở bán. Suất đã mở bán giữ lịch và giá. Job chạy khi khởi động và mỗi 30 giây để chuyển `on_sale → started → completed` theo giờ bắt đầu/kết thúc, kể cả khi phải bắt kịp nhiều bước. Dừng job khi shutdown. Booking kiểm tra cả trạng thái lẫn thời hạn bán.

## Index và đo hiệu năng

B1 dùng 16 index từ PK/UNIQUE và 5 B-tree cho đường truy vấn chính.

| Bảng | Cột |
| --- | --- |
| `showtimes` | `(room_id, starts_at, id)`, `(movie_id, starts_at, id)`, `(status, starts_at, id)` |
| `movie_genres` | `(genre_id, movie_id)` |
| `movies` | `(release_date DESC, id ASC)` |

Seed có 500 suất và 480 đơn vị ghế. Ưu tiên đo danh sách phim/suất, kiểm tra trùng lịch, đọc sơ đồ và tra giá. So sánh `EXPLAIN (ANALYZE, BUFFERS)` trước/sau với cùng dữ liệu. Dùng JOIN hoặc batch để tránh N+1, và `EXISTS` khi lọc phim theo suất để tránh đếm trùng.
