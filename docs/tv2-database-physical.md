# Thiết kế vật lý và dự toán truy vấn PostgreSQL

Đầu vào là mô hình logic TV2 v1 gồm 11 bảng. B1 và B2 dùng thiết kế này để tạo schema và dữ liệu mẫu. Các con số hiệu năng là dự toán cho B7. [Mô hình logic](tv2-database-logical.md) · [Hướng dẫn M1](tv2-m1-run.md)

## Nền tảng và kiểu dữ liệu

Giữ PostgreSQL 17, Knex 3 và pool hiện có `min: 2, max: 10` cho service lõi. CSDL dùng UTF-8; lưu timestamp có múi giờ, hiển thị theo Asia/Ho_Chi_Minh. Không thêm partition, cache, extension hoặc tablespace riêng với dữ liệu demo.

| Thuộc tính | Kiểu PostgreSQL và default |
| --- | --- |
| ID/FK của entity | `uuid`; backend cấp ID, không nhận ID từ body tạo mới |
| Metadata | `created_at`, `updated_at`: `timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP`; backend cập nhật updated_at khi sửa |
| Active | `boolean NOT NULL DEFAULT true` |
| Suất | `starts_at`, `ends_at`: `timestamptz NOT NULL`; `status text NOT NULL DEFAULT 'draft'` |
| Ngày phát hành | `date NOT NULL` |
| Tiền | `integer NOT NULL CHECK (> 0)`; tối đa 2.147.483.647 VND theo miền API |
| Thời lượng | `integer NOT NULL CHECK (duration_minutes > 0)` |
| Tọa độ ghế | `smallint NOT NULL CHECK (BETWEEN 0 AND 49)` |
| Miền cố định | `format`, `seat_type`, `status`: text + CHECK IN tập giá trị trong tài liệu logic |

### Độ dài chuỗi và null

| Bảng | Cột chuỗi |
| --- | --- |
| cinemas | name/city `varchar(100)`, address `varchar(300)` |
| rooms | name `varchar(80)` |
| seats | label `varchar(20)` |
| genres | name `varchar(80)` |
| movies | title `varchar(200)`, synopsis `varchar(5000)`, poster_url `varchar(2048)`, trailer_url `varchar(2048) NULL` |
| combos | name `varchar(100)`, description `varchar(1000)`, image_url `varchar(2048)` |

Mặc định các cột trong lược đồ logic là NOT NULL; chỉ trailer_url nullable. Bảng nối và showtime_prices không có ID riêng hoặc metadata. Chuỗi bắt buộc có CHECK không rỗng sau trim; các tên/nhãn dùng trong khóa còn kiểm tra giá trị đã trim, ví dụ `name = btrim(name) AND char_length(name) > 0`. API trim trước khi lưu. URL được Zod giới hạn HTTP/HTTPS; không cố tạo regex SQL để thay validation URL.

### Bảo vệ ràng buộc đúng tầng

| Tầng CSDL | Tầng service trong transaction |
| --- | --- |
| PK/AK, FK, NOT NULL, miền giá trị, giá dương, ends_at > starts_at | Chống trùng lịch, trạng thái chuyển hợp lệ, điều kiện active |
| FK ghép showtimes → room_formats | Đếm số format/thể loại/ghế; khóa sơ đồ khi phòng đã mở bán |
| UNIQUE ghế theo nhãn/vị trí, UNIQUE tổ hợp giá | Chọn đủ giá, ghi snapshot cùng mở bán; từ chối sửa lịch/giá đã bán |

PK/UNIQUE tạo index; FK phía bảng con không tự tạo index. CHECK không dùng để xác nhận dữ liệu của bảng khác. Các điểm này theo [PostgreSQL constraints](https://www.postgresql.org/docs/17/ddl-constraints.html); cách chia tầng ở trên là quyết định triển khai dự án.

Khi PATCH formats, API thay tập giá trị nhưng SQL chỉ thêm/xóa phần chênh lệch, giữ nguyên cặp room_id/format còn dùng. Không DELETE toàn bộ rồi INSERT lại vì FK RESTRICT của các suất hiện có sẽ chặn xóa.

## Ước lượng dữ liệu

Các con số sau là **giả định thiết kế**, không phải số liệu người dùng hay kết quả đo. Giữ 3 rạp, khoảng 30 phim, 500 suất theo B2; giả định mỗi rạp hai phòng và mỗi phòng 80 đơn vị ghế.

| Bảng/nhóm | Quy mô demo dự kiến |
| --- | --- |
| cinemas / rooms | 3 / 6 |
| room_formats | 6–18 dòng, vì mỗi phòng có 1–3 định dạng |
| seats | 6 × 80 = 480 dòng; sức chứa theo người có thể lớn hơn do ghế đôi |
| genres / movies / movie_genres | Giả định 8 / 30 / khoảng 60, trung bình hai thể loại/phim |
| price_rules | Tối đa 3 × 3 × 3 = 27 tổ hợp |
| combos | Giả định 6 |
| showtimes | Khoảng 500 |
| showtime_prices | Tối đa 500 × 3 = 1.500; draft chưa có giá nên thực tế thấp hơn |
| Cặp suất–ghế, phía TV3 | Tối đa khoảng 500 × 80 = 40.000 nếu vật chất hóa đầy đủ; TV3 quyết định cách lưu |

Kịch bản tăng trưởng để đánh giá sau: 6 phòng × 5 suất/ngày × 365 ngày ≈ 10.950 suất/năm, tối đa 32.850 dòng giá chốt và 876.000 cặp suất–ghế. Đây là kịch bản quy mô, không cam kết lưu lượng thực tế hoặc yêu cầu tạo lượng seed này.

## Ước lượng thao tác thường dùng

Giả định một lượt kiểm thử gồm 1.000 request người dùng vào API TV2. Tỉ lệ dùng để ưu tiên thiết kế, chưa phải telemetry; job và polling trạng thái ghế TV3 được xét riêng.

| Thao tác | Số request giả định | Đường truy cập chính |
| --- | --- | --- |
| Tìm/lọc/autocomplete phim | 350, 35% | movies + EXISTS movie_genres/showtimes khi có filter |
| Lịch chiếu theo ngày/rạp/phim | 300, 30% | rooms → showtimes; khoảng starts_at và status |
| Chi tiết phim/suất | 150, 15% | PK + join theo FK; ghép giá theo showtime_id |
| Đọc sơ đồ phòng theo suất | 100, 10% | showtimes PK → seats theo room_id, thứ tự hàng/cột |
| Rạp/thể loại/combo | 80, 8% | Danh mục nhỏ, thường đọc nhiều hơn ghi |
| Ghi catalog/lập lịch/mở bán | 20, 2% | Transaction, khóa room, kiểm tra và ghi tập nhỏ |

Job 30 giây chạy khoảng 2.880 lượt/ngày nếu service chạy liên tục, chỉ xử lý suất đến hạn. Giả định 20 người đang chọn ghế, polling mỗi 3 giây tạo khoảng 6,7 request/giây cho TV3; không dùng con số đó như lưu lượng API sơ đồ tĩnh TV2. Frontend nên cache sơ đồ và chỉ polling trạng thái động.

Truy vấn danh sách có thể cần thêm COUNT cho total; 1.000 request không đồng nghĩa 1.000 câu SQL. Lấy quan hệ theo join hoặc một batch cho cả trang, không query một lần cho mỗi item. Filter phim theo suất nằm trong cùng EXISTS để tránh sai điều kiện và đếm trùng phim.

## Index khởi điểm

Tất cả index ban đầu là B-tree. Chọn cột bằng điều kiện lọc và thứ tự sort; thứ tự cột có ý nghĩa trong [index nhiều cột](https://www.postgresql.org/docs/17/indexes-multicolumn.html). Hướng sort khác nhau giữa các cột cần khai báo tương ứng theo [PostgreSQL ORDER BY](https://www.postgresql.org/docs/17/indexes-ordering.html).

### Index đã có từ khóa

11 PK tạo 11 index. AK tạo thêm 5: rooms `(cinema_id, name)`; seats `(room_id, label)` và `(room_id, row_index, column_index)`; genres `(name)`; price_rules `(cinema_id, format, seat_type)`. Tổng cộng **16 index tự có từ ràng buộc**; không tạo index trùng.

PK room_formats, movie_genres, showtime_prices đã hỗ trợ truy vấn theo cột đầu lần lượt là room_id, movie_id, showtime_id. UNIQUE tọa độ seats đã hỗ trợ lấy sơ đồ theo phòng và thứ tự hàng/cột.

### Năm index thêm ở B1

| Tên dự kiến | Cột | Lý do |
| --- | --- | --- |
| `showtimes_room_start_idx` | `(room_id, starts_at, id)` | Kiểm tra lịch cùng phòng; lọc khoảng giờ và lịch theo phòng; hỗ trợ kiểm tra tham chiếu room_formats qua room_id |
| `showtimes_movie_start_idx` | `(movie_id, starts_at, id)` | Lịch theo phim và FK movie |
| `showtimes_status_start_idx` | `(status, starts_at, id)` | Public on_sale theo giờ; job tìm suất đến hạn; status đơn lẻ không đủ hữu ích |
| `movie_genres_genre_idx` | `(genre_id, movie_id)` | Lọc phim theo thể loại và FK genre; đảo chiều PK có sẵn |
| `movies_release_id_idx` | `(release_date DESC, id ASC)` | Khớp sort mặc định danh sách phim; giữ phân trang ổn định khi trùng ngày |

Tổng dự kiến **21 index cho 11 bảng**. Riêng ba index thêm trên 500 suất tạo khoảng 1.500 entry; không suy ra dung lượng byte chính xác vì còn cấu trúc trang và giá trị dữ liệu. Với 30 phim, scan/sort có thể đã rẻ; giữ hay bỏ movies_release_id_idx sau số đo B7.

### Những index chưa thêm

- Không thêm index riêng cho is_active, format hoặc status chỉ vì chúng có trong filter; số giá trị ít, danh mục nhỏ.
- Không thêm index cinema_id vào showtimes vì cột này không tồn tại; đi từ rooms theo cinema_id rồi sang showtimes.
- Không tạo thêm seats(room_id) hoặc price_rules(cinema_id): index khóa ghép hiện có đã có prefix đó.
- Không coi B-tree title/lower(title) là lời giải cho tìm chuỗi con `%q%`. Với 30 phim, đo scan trước; công cụ tìm kiếm hay extension chỉ xem xét khi quy mô/số đo đòi hỏi.
- Không thêm index riêng cho ends_at ở bản đầu: số suất started đồng thời nhỏ, lọc status rồi kiểm tra ends_at đủ cho giả định sáu phòng.
- Chưa thêm partial index. Nếu sau này dùng predicate theo status, query phải tương thích với predicate; xem [PostgreSQL partial indexes](https://www.postgresql.org/docs/17/indexes-partial.html). Không đặt thời gian trôi như now() vào predicate vì biểu thức index phải [immutable](https://www.postgresql.org/docs/17/sql-createindex.html).

Đây là thiết kế index khởi điểm, không khẳng định planner sẽ luôn dùng mọi index. Không tạo index cho mọi tổ hợp filter/sort.

## Transaction cho thao tác nhạy cảm

### Lập lịch và thay đổi phòng

1. Bắt đầu transaction READ COMMITTED, khóa các room liên quan bằng FOR UPDATE theo thứ tự UUID tăng dần.
2. Đọc/khóa chia sẻ dữ liệu cha cần giữ ổn định trong quyết định, như phim/rạp đang hoạt động; với sửa suất, khóa showtime và kiểm tra lại room/status.
3. Kiểm tra format qua FK và nghiệp vụ; tính ends_at theo phim, kiểm tra khoảng chiếm phòng. Thời gian server dùng cho quyết định phải lấy sau khi đã lấy được khóa, không tin thời gian client hoặc thời gian đã cũ trước lúc chờ khóa.
4. Ghi dữ liệu rồi commit; mọi đường tạo/sửa/xóa lịch, đổi sơ đồ và mở bán tuân thủ khóa room.

Với suất mới `[new_start, new_end + 15 phút)`, overlap khi `old_start < new_end + 15 phút` và `old_end + 15 phút > new_start`. Biên đúng bằng nhau được phép. Chỉ khóa những suất overlap không đủ bảo vệ khi phòng chưa có suất; khóa hàng room làm điểm đồng bộ. Đây là giao thức ứng dụng dùng [row lock PostgreSQL](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS), không phải ràng buộc SQL tự bảo vệ mọi lệnh ghi tùy ý.

Sửa phim/rạp phải khóa bản ghi cha trước khi kiểm tra điều kiện sử dụng; các đường lập lịch/mở bán đọc cha bằng khóa chia sẻ để tránh vừa kiểm tra active/thời lượng xong thì bị sửa. Các đường sửa cha không quay lại khóa room ngược thứ tự. Booking chỉ khóa showtime rồi tồn kho của TV3, không quay lại khóa room.

### Mở bán

Khóa room và showtime, xác nhận đủ ghế/giá và các điều kiện active/thời gian. Đọc tập giá hiện hành, INSERT showtime_prices và đổi status trong một transaction. Gửi lại trạng thái hiện tại không tạo thêm giá; PK snapshot chặn trùng. Khi thiếu giá, rollback toàn bộ.

Không lưu available_count, total_seats hoặc occupancy vào catalog để tránh cơ chế đồng bộ thừa; tính theo quan hệ hiện có. Mọi đường ghi qua API vẫn phải kiểm tra auth và phạm vi rạp do TV1 cung cấp.

## Kế hoạch kiểm chứng ở M1 và B7

| Nhóm | Kiểm chứng cần chạy khi có migration |
| --- | --- |
| Schema | Tạo sạch, rollback trên DB test; FK sai phòng/format, UUID thiếu, giá âm, trùng ghế/khóa ghép và null bị chặn |
| Chuẩn hóa/API | Room formats và movie genres round-trip qua bảng nối; JSON vẫn đúng contract; không thêm cột mảng/giá trị suy ra |
| Cạnh tranh | Hai transaction cùng đặt lịch phòng trống chỉ một thành công; sửa cha/format/sơ đồ đồng thời với mở bán không lọt điều kiện |
| Truy vấn | Lịch theo rạp/ngày, theo phim/ngày, phim theo genre/q, sơ đồ, giá và job; không N+1; COUNT không đếm trùng |
| Index | Seed xong ANALYZE; so sánh EXPLAIN (ANALYZE, BUFFERS) trước/sau trên bản test cùng dữ liệu; bỏ index không có lợi |
| Số đo | Ghi cấu hình máy, dữ liệu, query/params, số lần và thời gian; mục tiêu danh sách dưới 200 ms là mục tiêu cần đo, không phải kết quả đã đạt |

EXPLAIN ANALYZE thực thi câu truy vấn để đo; cách đọc plan/buffers theo [PostgreSQL EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html). Trên bảng nhỏ planner chọn sequential scan có thể là hợp lý, không ép tắt seqscan để tạo kết quả đẹp.

Đo dung lượng thực bằng `pg_relation_size` và `pg_indexes_size` sau khi có bảng. Cấu hình B1 đặt `statement_timeout` trên mỗi connection và yêu cầu URL riêng cho môi trường test.
