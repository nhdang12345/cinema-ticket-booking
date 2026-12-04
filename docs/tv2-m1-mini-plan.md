# Chuẩn bị M1 Migration và dữ liệu mẫu TV2

M1 gồm migration B1, seed B2 và kiểm thử trên PostgreSQL. Các bước chạy local nằm trong [hướng dẫn M1](tv2-m1-run.md).

## Những cập nhật ảnh hưởng TV2

| Cập nhật thực tế | Cách đồng bộ |
| --- | --- |
| E1 có API client, query key và AuthContext khung | Dùng chung client, giữ envelope `{ data, pagination }`; auth thật vẫn do TV1 làm |
| E3 gửi sort dưới dạng `title:asc` | Hợp đồng TV2 chuyển sang `sort=<field>:<asc|desc>`; không sửa hook hoặc thêm hai cách parse vào backend |
| Ví dụ DataTable dùng items/total | Đã sửa ví dụ sang data/pagination.total, chọn releaseDate làm sort mặc định hợp lệ; không đổi logic component |
| E2 menu gộp rạp/phòng và giá/combo | Màn hình `/admin/cinemas`, `/admin/pricing`; route HTTP resource giữ nguyên, không đồng nhất URL màn hình với API |
| E6 tự migrate rồi seed khi `SEED_ON_START=true` | B1 dùng cấu trúc Knex hiện có; B2 phải an toàn khi container khởi động lại |
| Bản develop lấy về chưa có migration catalog/auth/booking | B1 tạo 11 bảng TV2. Các thành viên phụ trách tự thêm bảng auth/booking |

## Baseline đã kiểm tra trước khi viết B1/B2

- Đã chạy `npm ci` theo lockfile; package-lock không thay đổi.
- `npm test`: 26 test hiện có pass. Đây là test component/format/health, chưa kiểm chứng PostgreSQL hoặc migration TV2.
- `npm run build -w apps/web`: pass.
- `docker compose --env-file .env.example config --quiet`: pass; chỉ kiểm tra cấu hình, không khởi động container.
- Docker CLI có, nhưng daemon Docker Desktop chưa chạy; chưa khởi động CSDL hoặc kiểm chứng Docker Compose.
- Node local là 24.11.1; npm báo engine của jsdom 31.0.1 yêu cầu `^22.22.2 || ^24.15.0 || >=26.0.0`. Test/build vẫn pass ở lần chạy này; nên dùng Node 22 đáp ứng engine để đồng bộ CI, không tự hạ dependency hoặc sửa lockfile.

Baseline này được đo trước khi thêm migration và seed. Kết quả chạy M1 được ghi riêng bên dưới.

## Các bước thực hiện B1

| Bước | Công việc | Đầu ra cần có |
| --- | --- | --- |
| 1. Kết nối dev/test | Mở Docker Desktop, chạy db; chỉ định URL dev và test riêng. Bỏ fallback test → dev trong knexfile và kiểm tra đích trước mọi thao tác reset/rollback test | Thiếu/sai DATABASE_URL_TEST phải dừng rõ ràng; không chạm cinema_core khi test |
| 2. Migration nền | cinemas, genres, movies, combos → rooms, movie_genres, price_rules | PK/AK/FK, miền giá trị và metadata đúng logic v1 |
| 3. Migration phụ thuộc | room_formats, seats → showtimes → showtime_prices | FK ghép phòng/format; không lưu mảng formats hoặc capacity/cinema_id suy ra |
| 4. Index và cấu hình | 16 index từ khóa + 5 index bổ sung theo [thiết kế vật lý](tv2-database-physical.md); statement_timeout cho mọi connection | Không tạo index trùng; tên/index columns kiểm chứng được |
| 5. Test PostgreSQL | Apply sạch, kiểm tra constraint và rollback/re-apply trên DB test riêng | Bảng, FK sai format, trùng ghế/giá, null, giá âm được kiểm tra bằng DB thật |

Theo cấu hình B1, Knex CLI đọc `.env` ở gốc repo và ưu tiên biến do terminal/Docker/CI truyền sẵn. Test yêu cầu URL riêng trỏ `cinema_test`. Pool đặt `statement_timeout` 5 giây cho từng connection.

CI có PostgreSQL và `DATABASE_URL_TEST`. B1 bổ sung bước `npm run test:db -w services/api` và test schema tạm. B2 bổ sung test generator và seed. Test cấu hình, generator và health có thể chạy riêng khi không có CSDL.

## Điều kiện cho B2 tương thích Docker mới

- Dùng ID ổn định và một transaction cho bộ demo TV2; chỉ nạp tự động khi catalog trống. Nếu có dữ liệu, bỏ qua và giữ nguyên dữ liệu người dùng.
- Kiểm tra và nạp dữ liệu cần được tuần tự hóa khi có hai tiến trình khởi động đồng thời; không dựa vào kiểm tra rỗng ở ngoài transaction.
- Không dùng TRUNCATE/delete-all/upsert ghi đè để seed lúc khởi động. Chạy lại không tăng số bản ghi, đổi ngày suất cũ hay ghi đè dữ liệu đã sửa.
- Dùng mốc ngày tương đối cho lần nạp đầu; test dùng clock cố định. Có 3 rạp, khoảng 30 phim và 500 suất không trùng lịch, cùng đủ ghế/giá/snapshot.
- Khi chưa cần seed hoặc dùng production, cấu hình `SEED_ON_START=false`; không thay default demo của nhóm trong task TV2.
- TV1/TV3 bổ sung seed của mình theo thứ tự phụ thuộc và cùng nguyên tắc không phá dữ liệu. Không tạo bảng giả cho họ để seed TV2 chạy.

## Tiêu chí sẵn sàng sang bước triển khai

- [x] Local đã cập nhật commit mới và có nhánh task.
- [x] Hợp đồng sort, envelope và route màn hình được đối chiếu với frontend hiện có.
- [x] Mô hình 11 bảng không bị thay đổi bởi các PR mới.
- [x] Dependency, test và build baseline đã kiểm tra.

Phản hồi giao diện auth/booking/OpenAPI từ TV1/TV3 vẫn cần trước tích hợp nghiệp vụ, nhưng không chặn migration catalog độc lập. Không chạy lệnh xóa volume để làm mới dữ liệu phục vụ lượt chuẩn bị này.
