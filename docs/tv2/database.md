# Thiết kế CSDL TV2

Theo thiết kế, `cinema_core` chứa catalog TV2, auth TV1 và booking TV3. TV3 phụ trách các CSDL `cinema_payment` và `cinema_notification`. Giữa các service, trao đổi ID qua API. Các FK trong core được thêm sau khi bảng cha có migration.

## Trạng thái và trách nhiệm

| Phần | Trạng thái code B5 | Phụ trách |
| --- | --- | --- |
| 11 bảng catalog trong B1 và dữ liệu demo B2 | Đã triển khai bằng migration/seed | TV2 |
| Quy tắc sửa/xóa rạp, phòng và thay sơ đồ ghế | Đã triển khai trong service B3; quản trị chờ auth | TV2 cung cấp, TV1 tích hợp A6 |
| CRUD thể loại/phim/giá/combo, tính tiền ghế và khóa đọc combo | Đã triển khai trong module catalog B4; quản trị chờ auth, helper chờ caller booking | TV2 cung cấp; TV1 tích hợp A6, TV3 tích hợp D5/D6 |
| Bảng auth, booking và các FK ngoài catalog trong ERD | Đề xuất liên kết; chưa có migration tương ứng trong nhánh này | TV1 · A1 và TV3 · D5–D7 xác nhận/triển khai |
| Bảng giao dịch/webhook và thông báo/lần thử gửi | Phác thảo, chưa có migration tương ứng trong nhánh này | TV3 · D2–D4 thiết kế chi tiết |
| Chống trùng lịch, mở bán, snapshot giá và job chuyển trạng thái | Đã triển khai service/job B5 và test; caller booking chờ TV3 | TV2 · B5; phối hợp booking với TV3 |

ERD mô tả cả thiết kế dự kiến, không khẳng định mọi bảng đã tồn tại. Kiểm tra migration của nhánh đang dùng và [trạng thái các điểm tích hợp](api.md#phối-hợp) trước khi thêm FK hoặc gọi service.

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

Các quy tắc dưới đây đã có phần cung cấp B5; caller booking còn chờ TV3 review/tích hợp. B3 khóa phòng khi sửa/xóa và thay sơ đồ. B4 khóa phim khi sửa/xóa, chặn thay thời lượng nếu còn suất chưa hoàn thành và chặn tắt phim có suất on_sale/started. Helper combo B4 và helper suất B5 giữ khóa chia sẻ đến khi transaction của caller kết thúc. Bộ test PostgreSQL kiểm tra lịch, snapshot, rollback và cạnh tranh khóa; xem runbook để chạy trên môi trường của từng thành viên.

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
