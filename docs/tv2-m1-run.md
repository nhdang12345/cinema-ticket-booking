# Chạy và kiểm tra M1 trên máy của bạn

Hướng dẫn này dùng khi nhánh làm việc đã có migration B1 và seed B2. Chạy các lệnh lần lượt trong PowerShell ở gốc repo.

## Chuẩn bị

Mở Docker Desktop, chờ engine chạy. Trong VS Code chọn Terminal → New Terminal, dùng PowerShell:

```powershell
Set-Location 'B:\Code\Github\cinema-ticket-booking'
node --version
npm.cmd --version
```

Nên dùng Node 22 từ 22.22.2 hoặc Node 24 từ 24.15.0 để đáp ứng engine của dependency frontend hiện có. Nếu chưa cài dependency hoặc lockfile thay đổi, chạy:

```powershell
npm.cmd ci
```

Tạo .env nếu chưa có; không ghi đè file bạn đã cấu hình:

```powershell
if (-not (Test-Path -LiteralPath .env)) {
  Copy-Item -LiteralPath .env.example -Destination .env
}
```

Mở .env và kiểm tra POSTGRES_USER/PASSWORD/PORT cùng hai URL. Với giá trị mẫu mặc định:

```dotenv
DATABASE_URL=postgres://postgres:change_me@localhost:5432/cinema_core
DATABASE_URL_TEST=postgres://postgres:change_me@localhost:5432/cinema_test
```

Nếu đổi mật khẩu/user/cổng, cập nhật cả hai URL; ký tự đặc biệt trong mật khẩu cần URL-encode. Test URL bắt buộc dùng cinema_test, không có query/fragment và không trùng đích development. CLI tự đọc .env ở gốc repo; biến đã được đặt trong terminal hoặc CI/Docker có ưu tiên cao hơn.

## 1 Chạy PostgreSQL

```powershell
docker compose up -d db
docker compose ps db
```

Đợi db hiển thị healthy. Chỉ cần service db cho M1, chưa cần khởi động cả hệ thống.

```powershell
docker compose exec db psql -U postgres -d postgres -c "SELECT datname FROM pg_database WHERE datname IN ('cinema_core', 'cinema_test');"
```

Nếu đổi POSTGRES_USER thì thay `postgres` sau `-U`. Kết quả cần có cả cinema_core và cinema_test. Nếu dùng volume cũ và thiếu một CSDL, chỉ chạy lệnh tạo CSDL còn thiếu:

```powershell
docker compose exec db psql -U postgres -d postgres -c "CREATE DATABASE cinema_test;"
```

Tương tự với cinema_core nếu thiếu. Không cần xóa volume hoặc chạy lại init.sql để làm bước này.

## 2 Kiểm tra cấu hình và schema trên CSDL test

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
```

Lệnh đầu kiểm tra config, generator demo và health, không cần CSDL. Lệnh thứ hai phải kết nối PostgreSQL thật; thiếu/sai test URL sẽ fail, không skip hoặc fallback.

Test DB tạo schema ngẫu nhiên `tv2_b1_...` trong cinema_test, apply/rollback/re-apply migration, kiểm tra constraint/index và seed, sau đó xóa schema tạm đó. Không reset schema public hay cinema_core. Cần tài khoản test có quyền tạo schema; tài khoản PostgreSQL local mặc định đáp ứng điều này.

Nếu có lỗi, giữ nguyên database và gửi lại phần báo lỗi; chưa chuyển sang các lệnh tiếp theo.

## 3 Áp dụng migration vào database dev

Sau khi test pass:

```powershell
npm.cmd run migrate -w services/api -- --env development
npm.cmd run migrate:status -w services/api -- --env development
```

Migration `20261204000100_create_catalog.js` phải nằm trong danh sách đã áp dụng. Nó tạo 11 bảng catalog và 21 index; Knex còn có hai bảng metadata riêng. `db/init.sql` chỉ tạo database, không chứa DDL của bảng nghiệp vụ.

## 4 Nạp dữ liệu demo

```powershell
npm.cmd run seed -w services/api -- --env development
```

Khi catalog trống: có 3 rạp, 6 phòng, 480 đơn vị ghế, 30 phim, 500 suất, 27 cấu hình giá, 6 combo và giá chốt cho suất đã mở bán. Ngày lịch tính theo thời điểm nạp đầu; ảnh là URL minh họa example.com, chưa phải kho ảnh cho giao diện.

Nếu bất kỳ bảng catalog nào đã có dữ liệu, seed bỏ qua toàn bộ để giữ nguyên dữ liệu đó. Chạy lại seed không tự bù dữ liệu đã xóa, đổi ngày suất hoặc ghi đè dữ liệu bạn sửa. Số lượng/lượt gửi mà Knex báo là số file seed đã gọi, không chứng minh có thêm dữ liệu.

Kiểm tra số lượng bằng lệnh đọc:

```powershell
docker compose exec db psql -U postgres -d cinema_core -c "SELECT 'cinemas' AS name, count(*) FROM cinemas UNION ALL SELECT 'movies', count(*) FROM movies UNION ALL SELECT 'showtimes', count(*) FROM showtimes;"
```

Với database trống vừa nạp, kết quả lần lượt là 3, 30, 500. Có thể chạy lại lệnh seed rồi lệnh đếm để kiểm tra không nhân đôi.

## 5 Kiểm tra trước khi tạo PR

```powershell
npm.cmd test
npm.cmd run test:db -w services/api
git diff --check
```

CI cũng chạy test DB riêng với PostgreSQL. Ghi nhận kết quả kiểm tra trong PR. CRUD, chuyển trạng thái suất và chống trùng lịch khi ghi qua API thuộc các task sau.
