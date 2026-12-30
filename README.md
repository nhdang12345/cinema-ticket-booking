# Cinema Ticket Booking System

Web đặt vé xem phim trực tuyến cho chuỗi rạp: SPA React + 3 service Node.js/Express theo kiến trúc hướng dịch vụ (SOA).

## Bản triển khai

| | Địa chỉ |
| --- | --- |
| Web | https://cinema-ticket-booking-two.vercel.app |
| Swagger UI | https://cinema-api-ezfy.onrender.com/api/docs/ |
| OpenAPI (JSON) | https://cinema-api-ezfy.onrender.com/api/openapi.json |

Web chạy trên Vercel; ba service và PostgreSQL chạy trên Render. Gói miễn phí của Render cho service ngủ khi không có truy cập, nên lần mở đầu tiên có thể mất khoảng một phút. Đăng nhập bằng [tài khoản demo](#tài-khoản-demo).

## Kiến trúc

| Thành phần | Thư mục | Cổng | Phụ trách chính |
| --- | --- | --- | --- |
| SPA React | `apps/web` | 5173 (dev) / 8080 (Docker) | TV4 (khung), mỗi người trang của mình |
| Service lõi | `services/api` | 4000 | TV1, TV2, TV3 |
| Service thanh toán | `services/payment` | 4001 | TV3 |
| Service thông báo | `services/notification` | 4002 | TV3 |
| PostgreSQL 17 | `db/` | 5432 | TV2 |
| Mailpit (xem email) | – | 8025 | – |

## Tài liệu phát triển

Thành viên bắt đầu từ các tài liệu sau trước khi triển khai hoặc tích hợp:

- [Yêu cầu đồ án](REQUIREMENTS.md), [phân công task](scripts/tasks.tsv) và [quy tắc làm việc](CONTRIBUTING.md).
- [Service API lõi](services/api/README.md): endpoint hiện có, cách chạy và cấu trúc module.
- [Tài liệu TV2](docs/tv2/README.md): thiết kế CSDL, hợp đồng API, JSON mẫu, migration/seed/test và các điểm tích hợp với TV1/TV3/TV4.

Đọc trạng thái trong tài liệu TV2 trước khi dùng endpoint hoặc hàm được mô tả. Nội dung **đề xuất** chưa phải chức năng đã có; nội dung **đã triển khai** có thể vẫn **chờ tích hợp** với phần của thành viên khác. Trạng thái được ghi theo code trong nhánh đang đọc, không tự đồng nghĩa đã merge hoặc được nhóm xác nhận.

## Chạy bằng Docker

```bash
cp .env.example .env      # sửa mật khẩu/khóa nếu cần
npm run keys:service      # chép hai dòng kết quả vào .env
docker compose up --build
```

- Web: http://localhost:8080
- API: http://localhost:4000/health
- Email: http://localhost:8025

## Chạy để phát triển

```bash
npm install
docker compose up db mailpit -d
npm run dev:api           # mỗi service một terminal
npm run dev:web
npm test                  # chạy test toàn bộ
```

## Tài khoản demo

| Vai trò | Email | Mật khẩu |
| --- | --- | --- |
| Admin | `admin@cinema.local` | `Demo@1234` |
| Quản lý rạp | `manager.a@cinema.local` / `manager.b@cinema.local` | `Demo@1234` |
| Nhân viên rạp | `staff.a@cinema.local` | `Demo@1234` |
| Khách hàng | `customer@cinema.local` | `Demo@1234` |

## Biến môi trường

Mọi biến và giá trị mẫu cho máy local nằm trong [.env.example](.env.example). Mỗi service kiểm tra biến khi khởi động và dừng ngay nếu thiếu hoặc sai. Không commit `.env`. Biến `VITE_*` được đưa vào bundle phía trình duyệt nên không được chứa bí mật.

## Thành viên

| | Họ tên | MSSV | GitHub | Phần phụ trách |
| --- | --- | --- | --- | --- |
| TV1 | Nguyễn Tiến Đạt | 24120283 | NguyenDat251220061 | Xác thực, phân quyền, bảo mật |
| TV2 | Dương Thiên Bảo | 21120202 | dtb-0412 | Rạp, phim, suất chiếu, CSDL |
| TV3 | Trần Trọng Trí | 20120221 | Notistris | Đặt vé, thanh toán, thông báo, OpenAPI |
| TV4 | Nguyễn Hải Đăng | 24120277 | nhdang12345 | Khung frontend, thống kê, Docker, CI/CD, deploy |

## Video demo

| | Nội dung | Link |
| --- | --- | --- |
| TV1 | Đăng ký, xác thực email, lịch sử vé, quản lý người dùng | https://www.youtube.com/watch?v=QxZwzX_32gg |
| TV2 | Thiết lập hệ thống, tìm phim, SSR và CSR | https://youtu.be/Fnoq8hpE-UM |
| TV3 | Đặt vé khách hàng và khách vãng lai, tra cứu, hủy vé | https://youtu.be/gOghBX7Ue3E |
| TV4 | Vận hành suất chiếu, soát vé, dashboard, Docker, CI/CD | https://youtu.be/0gxShBaOotw?si=OphPwpv3hL4jtkdj |

Quy tắc làm việc: xem [CONTRIBUTING.md](CONTRIBUTING.md).
