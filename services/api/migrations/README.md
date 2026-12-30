# Catalog migration TV2

`20261204000100_create_catalog.js` tạo 11 bảng theo thiết kế TV2. [Thiết kế CSDL](../../../docs/tv2/database.md)

- cinemas, genres, movies, combos.
- rooms, movie_genres, price_rules.
- room_formats, seats.
- showtimes, showtime_prices.

Migration không tham chiếu user/booking của thành viên khác. Có 11 PK, 5 UNIQUE nghiệp vụ và 5 index bổ sung; FK phòng/format dùng khóa ghép. Down xóa bảng theo thứ tự ngược, không CASCADE các bảng phụ thuộc do task khác thêm.

PK/FK/CHECK/NOT NULL thuộc B1. Điều kiện active, giới hạn số bản ghi con, khóa sửa sơ đồ, chuyển trạng thái và chống trùng lịch cần service thực hiện ở B3–B5; việc có bảng không đồng nghĩa các API đã sẵn sàng.

Bộ test DB kiểm tra migration, constraint, index và rollback/re-apply trong schema tạm trên `cinema_test`. [Hướng dẫn chạy TV2](../../../docs/tv2/runbook.md)

`seeds/001_catalog_demo.js` nạp bộ demo trong một transaction khi toàn bộ catalog trống. Test PostgreSQL kiểm tra chạy lại, nạp đồng thời và rollback khi seed gặp lỗi.
