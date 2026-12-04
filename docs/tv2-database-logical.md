# Thiết kế logic CSDL TV2

**Bản chốt TV2 v1 — 03/12/2026.** Tài liệu này chuyển [ERD](tv2-data-design.md) thành lược đồ quan hệ để làm đầu vào migration B1. Phần TV2 được chốt theo các quyết định của người dùng; phần auth/booking/thanh toán/thông báo chỉ xác định giao điểm để chủ task thiết kế và migrate sau.

Thiết kế đi theo thứ tự: **quy tắc nghiệp vụ → thuộc tính và khóa → chuẩn hóa → ràng buộc → lược đồ cuối**. Kiểu PostgreSQL, truy vấn và index nằm trong [thiết kế vật lý](tv2-database-physical.md).

## Quyết định nghiệp vụ làm cơ sở

| Nhóm | Quyết định |
| --- | --- |
| Giá | Giá cố định theo rạp × định dạng × loại ghế; giá double cho cả cặp; chốt giá khi mở bán. Không thêm giá cuối tuần/ngày lễ |
| Sơ đồ | Ghế thuộc phòng; khóa thay sơ đồ sau khi phòng từng có suất mở bán, kể cả khi các suất đã kết thúc |
| Lịch | Một suất thuộc một phim và một phòng/định dạng; tính giờ kết thúc khi tạo/sửa draft; dọn phòng cố định 15 phút |
| Trạng thái | `draft → on_sale → started → completed`; job kiểm tra mỗi 30 giây; đến giờ bắt đầu thì ngừng bán dù job chưa cập nhật |
| Lịch sử | Không sửa lịch/giá suất đã mở bán; dữ liệu booking/vé giữ snapshot ở phần TV3 |
| Phạm vi | Backend TV2 làm trước; frontend B8–B10 làm sau; không triển khai auth hay booking thay thành viên khác |

Giá, khoảng dọn phòng, khóa sơ đồ và job đã được người dùng xác nhận. Các giới hạn kỹ thuật khác bám hợp đồng API và có thể điều chỉnh trong migration nếu không đổi ý nghĩa dữ liệu.

## Chuẩn hóa dữ liệu

Mục tiêu là **3NF theo các phụ thuộc hàm nghiệp vụ đã xác định**, không chỉ thêm ID vào mọi bảng. Kiểm tra lần lượt thuộc tính đa trị, phụ thuộc một phần vào khóa ghép và phụ thuộc bắc cầu. Khái niệm các dạng chuẩn tham khảo [Microsoft Learn](https://learn.microsoft.com/en-us/previous-versions/troubleshoot/microsoft-365/microsoft-365-apps/access/database-normalization-description).

| Bước kiểm tra | Áp dụng vào mô hình |
| --- | --- |
| 1NF | Mỗi ô lưu một giá trị thuộc miền đã chọn. Thể loại phim qua `movie_genres`; tập định dạng phòng qua **`room_formats`**, không lưu CSV hoặc mảng thành viên trong bảng cha |
| 2NF | Với `movie_genres`, `room_formats`, không có thuộc tính ngoài khóa. Với `showtime_prices`, amount phụ thuộc cả suất và loại ghế, không chỉ một phần khóa |
| 3NF | Không đưa tên/địa chỉ rạp vào room/showtime; không đưa thông tin phim vào showtime; không lưu `cinema_id` lặp ở showtime hoặc capacity lặp ở seats |

Điều chỉnh so với ERD ban đầu: **thêm `room_formats(room_id, format)`, tổng cộng 11 bảng TV2**. API vẫn nhận/trả `formats: [...]`; đây là định dạng trao đổi, khác cách lưu quan hệ trong CSDL. Lựa chọn tách tập thành viên cũng phù hợp với [lưu ý về array của PostgreSQL](https://www.postgresql.org/docs/17/arrays.html#ARRAYS-SEARCHING).

Không tách city, loại ghế hoặc trạng thái thành nhiều bảng tra cứu chỉ để tăng số bảng. City hiện là một thuộc tính; các miền format/seat_type/status có tập giá trị cố định và chưa có thuộc tính riêng cần quản lý.

### Khóa ứng viên và phụ thuộc hàm

`K → thuộc tính còn lại` nghĩa là biết khóa K thì xác định được toàn bộ thuộc tính của một dòng. Chỉ dùng các phụ thuộc được nghiệp vụ bảo đảm, không suy ra từ dữ liệu demo tình cờ giống nhau.

| Quan hệ | Khóa ứng viên | Phụ thuộc cần giữ |
| --- | --- | --- |
| `cinemas` | `id` | id → name, city, address, is_active và metadata |
| `rooms` | `id`; `(cinema_id, name)` | Mỗi khóa → các thuộc tính còn lại |
| `room_formats` | `(room_id, format)` | Cặp khóa xác định một định dạng được phòng hỗ trợ |
| `seats` | `id`; `(room_id, label)`; `(room_id, row_index, column_index)` | Mỗi khóa → các thuộc tính còn lại |
| `genres` | `id`; `name` | Mỗi khóa → các thuộc tính còn lại |
| `movies` | `id` | id → thông tin phim; title không phải khóa vì phim có thể trùng tên |
| `movie_genres` | `(movie_id, genre_id)` | Cặp khóa xác định một liên kết, không có thuộc tính dư |
| `price_rules` | `id`; `(cinema_id, format, seat_type)` | Mỗi khóa → amount, is_active và metadata |
| `combos` | `id` | id → name, description, image_url, price, is_active và metadata |
| `showtimes` | `id` | id → movie_id, room_id, format, starts_at, ends_at, status và metadata |
| `showtime_prices` | `(showtime_id, seat_type)` | (showtime_id, seat_type) → amount |

Tên phòng chỉ duy nhất trong một rạp; nhãn/vị trí ghế chỉ duy nhất trong một phòng. Tên thể loại và tên phòng so sánh chính xác sau trim; chưa thêm cơ chế bỏ dấu/không phân biệt hoa thường vào khóa duy nhất.

### Vì sao vẫn lưu giờ kết thúc và giá chốt

`ends_at` là giờ kết thúc **của lịch đã xếp**, không phải một bản sao luôn đồng bộ theo thời lượng phim hiện tại. `showtime_prices.amount` là giá **đã chốt cho suất**, khác giá cấu hình hiện hành trong `price_rules`. Đây là các sự kiện lịch sử có ý nghĩa riêng, không phải thuộc tính dư cần tính lại từ catalog mỗi lần đọc.

Không lưu thêm duration của suất vì có thể lấy từ ends_at − starts_at; không lưu tổng tiền ghế trong bảng showtimes. TV3 quyết định các snapshot/giá trị tổng phục vụ đơn hàng trong phạm vi booking.

## Lược đồ quan hệ cuối

Ký hiệu: **PK** khóa chính, **AK** khóa ứng viên khác được UNIQUE, **FK** khóa ngoại, `?` là nullable. Các cột không có `?` đều bắt buộc. Metadata `created_at`, `updated_at` áp dụng cho tám bảng có PK `id`; các bảng nối/giá chốt không cần metadata ở phiên bản này.

```text
cinemas(
  id PK, name, city, address, is_active, created_at, updated_at
)

rooms(
  id PK, cinema_id FK -> cinemas.id, name, is_active,
  created_at, updated_at
  AK(cinema_id, name)
)

room_formats(
  room_id FK -> rooms.id, format
  PK(room_id, format)
)

seats(
  id PK, room_id FK -> rooms.id, label, row_index, column_index,
  seat_type, created_at, updated_at
  AK(room_id, label), AK(room_id, row_index, column_index)
)

genres(
  id PK, name, created_at, updated_at
  AK(name)
)

movies(
  id PK, title, synopsis, duration_minutes, release_date,
  poster_url, trailer_url?, is_active, created_at, updated_at
)

movie_genres(
  movie_id FK -> movies.id, genre_id FK -> genres.id
  PK(movie_id, genre_id)
)

price_rules(
  id PK, cinema_id FK -> cinemas.id, format, seat_type, amount,
  is_active, created_at, updated_at
  AK(cinema_id, format, seat_type)
)

combos(
  id PK, name, description, image_url, price, is_active,
  created_at, updated_at
)

showtimes(
  id PK, movie_id FK -> movies.id, room_id, format,
  starts_at, ends_at, status, created_at, updated_at
  FK(room_id, format) -> room_formats(room_id, format)
)

showtime_prices(
  showtime_id FK -> showtimes.id, seat_type, amount
  PK(showtime_id, seat_type)
)
```

FK ghép của showtimes bảo đảm cả phòng tồn tại lẫn format đã được khai báo cho phòng. Không cần thêm FK room_id → rooms riêng vì đã được bảo đảm qua room_formats → rooms. Không bỏ một room format đang được bất kỳ suất nào tham chiếu, kể cả completed; giữ quan hệ này giúp lịch sử còn hợp lệ.

### Miền giá trị và ràng buộc

| Nhóm | Ràng buộc |
| --- | --- |
| Format | `2D`, `3D`, `IMAX` |
| Ghế | `standard`, `vip`, `double`; double có sức chứa suy ra là 2, còn lại 1 |
| Trạng thái | `draft`, `on_sale`, `started`, `completed` |
| Giá | Đơn giá nguyên dương VND; một tổ hợp giá chỉ có một dòng, kể cả inactive; tái sử dụng bằng sửa/bật lại dòng cũ |
| Thời gian | ends_at > starts_at; timestamp có múi giờ; ngày phát hành là date |
| Tọa độ | Chỉ số nguyên 0–49; nhãn/vị trí không trùng trong phòng; tối đa 500 đơn vị ghế |
| Xóa | FK DELETE/UPDATE RESTRICT. Không cascade xóa lịch sử; dịch vụ chỉ gỡ bảng nối/ghế con khi tài nguyên chưa có phụ thuộc nghiệp vụ |

Những ràng buộc phải kiểm tra bằng transaction trong service: phòng có 1–3 định dạng, phim có 1–10 thể loại, đủ giá khi mở bán, khóa sơ đồ, trạng thái hợp lệ, điều kiện active và lịch không trùng. Không dùng CHECK chứa truy vấn bảng khác để giả lập các điều kiện đó.

## Phần của thành viên khác nên triển khai thế nào

**Thiết kế giao điểm trước, migrate bảng thật sau; không tạo bảng giả chỉ có ID để giữ chỗ.** Giữ khung service và các CSDL đã có trong repo. Lược đồ TV2 không phụ thuộc bảng auth/booking nên có thể triển khai trước, không cần bỏ FK hoặc tạo tài khoản giả trong catalog.

| Phần | Giao điểm cần thống nhất | Cách triển khai sau |
| --- | --- | --- |
| TV1, auth | UUID user; role/rạp; `users.cinema_id` tham chiếu cinemas | TV1 tạo users/roles/token. Thêm FK hoặc migration bổ sung quan hệ rạp sau khi cinemas đã có; không sửa migration TV2 |
| TV3, booking | showtime_id, seat_id, combo_id và user_id nullable cho guest | Đợi các bảng cha thực sự tồn tại rồi tạo FK trong migration booking; không tạo bảng user/booking rỗng thay TV1/TV3 |
| TV3, thanh toán | booking ID, transaction/event ID và amount qua API | Tự migrate `cinema_payment`; booking ID là tham chiếu logic, không FK chéo CSDL |
| TV3, thông báo | dữ liệu email/vé cần gửi và khóa chống gửi trùng qua API | Tự migrate `cinema_notification`; không đọc bảng user/booking của core |

FK ghế/booking phải bảo đảm ghế thuộc đúng phòng của suất. TV3 cần chọn cách kiểm tra và khóa tồn kho theo cặp `(showtime_id, seat_id)`; không thêm `isBooked` vào seats hoặc chỉ UNIQUE lịch sử booking rồi coi như đã chống đặt trùng.

### Thứ tự tạo bảng

1. TV2: cinemas, genres, movies, combos.
2. TV2: rooms, movie_genres, price_rules.
3. TV2: room_formats, seats.
4. TV2: showtimes rồi showtime_prices.
5. TV1/TV3: bảng và FK của mình theo các bảng cha đã có; các service phụ migrate độc lập.

Core dùng một lịch sử Knex migration; nhóm thống nhất thứ tự file theo phụ thuộc. Migration đã áp dụng không sửa lại; thêm migration mới. Không tắt kiểm tra FK để chạy sai thứ tự.

## Kết luận thiết kế

Chốt **11 quan hệ TV2** ở trên làm mô hình logic v1, đã rà khóa ứng viên và phụ thuộc hàm theo mục tiêu 3NF. API `formats` và `genres` vẫn là mảng nhưng được dựng từ quan hệ chuẩn hóa. Không thêm cột dự phòng hoặc bảng giả cho auth/booking/payment. Các thay đổi trong phạm vi thành viên khác vẫn cần họ xác nhận khi triển khai; chúng không chặn migration catalog độc lập của TV2.
