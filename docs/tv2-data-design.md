# ERD dữ liệu TV2

Sơ đồ tổng quan các entity, quan hệ và phần giao nhau giữa các thành viên. Phần TV2 đã có [mô hình logic v1](tv2-database-logical.md) và [thiết kế vật lý](tv2-database-physical.md); phần auth/booking và hai CSDL phụ vẫn là đề xuất để trao đổi với TV1/TV3.

## Sơ đồ phần lõi liên quan TV2

```mermaid
erDiagram
    cinemas ||--o{ rooms : contains
    rooms ||--o{ seats : contains
    rooms ||--o{ room_formats : supports
    room_formats ||--o{ showtimes : hosts
    movies ||--o{ showtimes : screens
    movies ||--o{ movie_genres : has
    genres ||--o{ movie_genres : classifies
    cinemas ||--o{ price_rules : configures
    showtimes ||--o{ showtime_prices : freezes
    users o|--o{ bookings : places
    showtimes ||--o{ bookings : receives
    bookings ||--o{ booking_seats : includes
    seats ||--o{ booking_seats : identifies
    bookings ||--o{ booking_combos : includes
    combos ||--o{ booking_combos : identifies
```

Cách đọc: `||` là một, `o{` là không hoặc nhiều, `o|` là không hoặc một. Ví dụ: một rạp có nhiều phòng; mỗi phòng thuộc đúng một rạp.

## Các entity TV2 phụ trách

| Entity | Ý nghĩa | Trường tiêu biểu |
| --- | --- | --- |
| `cinemas` | Cụm rạp | `id`, `name`, `city`, `address` |
| `rooms` | Phòng chiếu trong rạp | `id`, `cinema_id`, `name` |
| `room_formats` | Định dạng phòng hỗ trợ | `room_id`, `format` |
| `seats` | Ghế và vị trí trên sơ đồ phòng | `id`, `room_id`, `label`, `seat_type` |
| `movies` | Thông tin phim | `id`, `title`, `duration_minutes`, `release_date` |
| `genres` | Thể loại phim | `id`, `name` |
| `movie_genres` | Bảng nối phim và thể loại | `movie_id`, `genre_id` |
| `price_rules` | Bảng giá theo rạp, định dạng và loại ghế | `cinema_id`, `format`, `seat_type`, `amount` |
| `combos` | Combo bắp nước dùng chung | `id`, `name`, `price` |
| `showtimes` | Một lần chiếu phim tại một phòng | `id`, `movie_id`, `room_id`, `starts_at`, `status` |
| `showtime_prices` | Giá được chốt cho từng loại ghế của suất | `showtime_id`, `seat_type`, `amount` |

Đây là các trường tiêu biểu để hiểu mô hình, không phải danh sách cột đầy đủ. Giá cố định và chốt lúc mở bán đã được người dùng xác nhận. Tập formats được tách thành room_formats để chuẩn hóa; API vẫn nhận/trả mảng.

## Các quan hệ chính

- **Rạp → phòng → ghế:** đều là một–nhiều. Ghế thuộc phòng, không thuộc riêng một suất.
- **Phim ↔ thể loại:** nhiều–nhiều, thông qua `movie_genres`.
- **Phim/phòng → suất chiếu:** một phim có nhiều suất; một phòng có nhiều suất nhưng lịch không được trùng nhau.
- **Phòng/định dạng → suất:** FK ghép sang room_formats bảo đảm định dạng đã được khai báo cho đúng phòng.
- **Rạp → bảng giá; suất → giá chốt:** một–nhiều. Đổi bảng giá không sửa giá của suất đã mở bán.
- **Suất → đặt vé:** một–nhiều. Đơn có các dòng ghế/combo thông qua `booking_seats` và `booking_combos` của TV3.
- **Người dùng → đặt vé:** một–nhiều; đơn của khách vãng lai không bắt buộc liên kết tài khoản.

`users` thuộc TV1; `bookings`, `booking_seats`, `booking_combos` thuộc TV3, xuất hiện trên sơ đồ để thấy các điểm liên kết. TV3 còn phụ trách giữ ghế và vé; chúng không được mở rộng chi tiết trong sơ đồ TV2.

## Tổng quan ba CSDL

| CSDL | Nhóm entity | Phụ trách triển khai |
| --- | --- | --- |
| `cinema_core` | 11 entity TV2 ở trên | TV2 |
| `cinema_core` | `users`, `roles`, `refresh_tokens`, `email_verifications` | TV1 |
| `cinema_core` | Đặt vé, dòng ghế/combo, giữ ghế, vé và sự kiện webhook đã xử lý | TV3 |
| `cinema_payment` | `payment_transactions`, `webhook_deliveries` | TV3 |
| `cinema_notification` | `notification_requests`, `notification_attempts` | TV3 |

### Thanh toán

```mermaid
erDiagram
    payment_transactions ||--o{ webhook_deliveries : notifies
```

Một giao dịch thanh toán liên kết với mã đặt vé và có các sự kiện webhook gửi về service lõi. Mã đặt vé là tham chiếu qua API, không phải khóa ngoại xuyên CSDL.

### Thông báo

```mermaid
erDiagram
    notification_requests ||--o{ notification_attempts : sends
```

Một yêu cầu gửi email/vé có thể có nhiều lần gửi. TV3 có thể gộp thông tin lần gửi vào một bảng nếu đủ cho demo; đây là phác thảo, không yêu cầu thêm queue.

## Những điểm cần giữ khi triển khai

- ID entity dùng UUID. `movie_genres`, `room_formats`, `showtime_prices` dùng khóa ghép của các cột liên kết.
- Rạp của suất được suy từ phòng; sức chứa ghế được suy từ loại ghế. Không lưu lặp hai thông tin này.
- Đã chốt: khóa sửa sơ đồ khi phòng từng mở bán; hệ thống tự chuyển trạng thái suất bằng job mỗi 30 giây.
- Trạng thái giữ/bán ghế thuộc TV3, quản lý theo cặp suất–ghế; không đặt `isBooked` lên ghế tĩnh.
- Ba service chỉ truy vấn CSDL của mình; trao đổi qua API, không JOIN hoặc tạo khóa ngoại xuyên CSDL.

Thứ tự tạo bảng TV2: **rạp/phim/thể loại/combo → phòng/bảng nối/bảng giá → định dạng phòng/ghế → suất → giá chốt**. TV1/TV3 thêm bảng của mình sau các bảng được tham chiếu; migration hai service phụ chạy độc lập, không tạo bảng giả giữ chỗ.

Phạm vi chi tiết: [plan TV2](tv2-plan.md). Field API và validation: [hợp đồng API](tv2-api-contract.md). Trạng thái xác nhận: [mini-plan M0](tv2-m0-mini-plan.md).
