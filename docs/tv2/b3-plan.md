# Plan mini B3 · CRUD rạp, phòng và sơ đồ ghế

Nhánh: `feature/B3-cinemas-rooms`, tách từ `develop` sau PR B2 #9. Phạm vi theo B3 trong `scripts/tasks.tsv`, hợp đồng `docs/tv2/api.md` và quy trình `CONTRIBUTING.md`.

1. **API:** GET rạp public; CRUD rạp/phòng quản trị; GET/PUT sơ đồ ghế. Zod strict, DTO camelCase, phân trang và sort theo danh sách cho phép, envelope lỗi chung.
2. **Nghiệp vụ:** transaction cho ghi; bảo vệ FK, format đã có lịch, trạng thái active và ID ghế sau mở bán. Khóa hàng phòng trước khi thay sơ đồ. Manager chỉ đọc phòng trong rạp được gán.
3. **Bàn giao:** test schema, phân quyền và tích hợp PostgreSQL; đặc tả OpenAPI sinh từ Zod kèm lệnh kiểm tra CI; README module và runbook.

## Điều kiện nghiệm thu

- Endpoint chính có ca thành công/thất bại. Test DB chạy trên schema tạm ở `cinema_test`.
- Chứng minh rollback và chặn thay sơ đồ khi mở bán đồng thời; giữ nguyên dữ liệu khi lỗi.
- OpenAPI B3 khớp schema; chạy lint/test/build hiện có và kiểm tra thư viện theo CI.
- B4 (phim, giá, combo) và B5 (lập lịch) thực hiện ở nhánh task riêng.

## Phụ thuộc và quy trình review

- A6 của TV1 chưa có trên develop lúc bắt đầu. B3 kiểm tra `req.auth` đã xác minh và từ chối khi thiếu; fixture auth chỉ nằm trong test. Cần TV1 gắn middleware thật trước khi dùng API quản trị bằng JWT.
- D1 của TV3 chưa có. Cung cấp `openapi-b3.json` cùng hàm sinh để ghép vào OpenAPI chung.
- B5 phải tuân thủ giao thức khóa phòng và khóa chia sẻ tài nguyên cha đã mô tả trong thiết kế CSDL/module.
- Thành viên tự commit bằng tài khoản của mình với Conventional Commits. PR vào `develop`, liên kết issue B3 thật, CI xanh và ít nhất một thành viên khác approve; squash merge sau review.

## Ghi chú khi commit và mở PR

Mô tả commit/PR hoàn tất B3 cần nêu rõ mục đích của phần tài liệu bàn giao được bổ sung trong nhánh này. Dùng đoạn sau trong mục “Đã làm” của PR, điều chỉnh nếu phạm vi cuối cùng thay đổi:

> Bổ sung lối vào tài liệu từ README gốc và AGENTS.md để thành viên/AI agent tìm được thiết kế DB, API và hướng dẫn tích hợp TV2. Phân biệt phần đề xuất, phần đã triển khai và phần chờ tích hợp; ghi rõ người cung cấp/người sử dụng tại các điểm giao với TV1/TV3/TV4, giúp tránh gọi API/hàm chưa tồn tại hoặc hiểu nhầm thiết kế đã được cả nhóm xác nhận. Các thay đổi tài liệu này phục vụ bàn giao B3 và phối hợp phát triển các task tiếp theo.

Reviewer cần kiểm tra trạng thái mô tả khớp code, đặc biệt A6, D1, các API B4–B6 và ba hàm tích hợp booking còn dự kiến. Ghi rõ giới hạn auth, phạm vi coverage và kết quả kiểm tra thực tế khi mở PR; không đánh dấu CI hoặc tích hợp đã xong nếu chưa có bằng chứng.

## Xác minh local

- `npm.cmd test`, `npm.cmd run test:db -w services/api`: pass; gồm validation, HTTP API, phạm vi manager, FK, rollback và cạnh tranh khóa.
- Kiểm chứng cuối do người dùng chạy và xác nhận: `npm.cmd run openapi:check:b3 -w services/api`, test các workspace web/payment/notification, `npm.cmd run build`, `npm.cmd audit --audit-level=high` và `git diff --check` đều pass.
- `npm.cmd run lint` kết thúc thành công nhưng hiện chưa có workspace khai báo lint script; chưa có kiểm tra lint thực tế.
- Đã khắc phục lỗi resolve provider bằng cách chuyển `@vitest/coverage-v8` 5.1.2 về root và thêm cấu hình coverage chạy cả unit/HTTP lẫn PostgreSQL, tính toàn bộ `src/**/*.js`. Kết quả cuối người dùng cung cấp: 6 file test, 167 test pass; statements 82,95%, branches 79,50%, functions 86,66%, lines 82,68%. Đạt mục tiêu coverage 60%; `config.js`, `db.js`, `server.js` và generator `openapi.js` vẫn chưa được test thực thi trong lượt đo này.
- Review đã sửa so sánh UUID `cinemaId` của manager để chấp nhận khác hoa/thường. Test tích hợp mới đã pass trong lượt đo 167 test nêu trên, vẫn giữ kiểm tra 404 cho rạp ngoài phạm vi.
- Môi trường local Node 24.11.1 chạy được test/build nhưng npm cảnh báo engine của jsdom; CI dùng Node 22 theo cấu hình hiện có.
- Đây là kết quả local. CI trên GitHub, xác thực JWT thật, review đồng đội và E2E toàn hệ thống chưa được xác nhận.
