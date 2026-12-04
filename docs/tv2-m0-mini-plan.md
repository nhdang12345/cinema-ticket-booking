# Mini plan M0 Chốt thiết kế backend TV2

**Mục tiêu:** thống nhất ai làm gì, dữ liệu liên kết ra sao và frontend gọi API nào trước khi bắt đầu migration/API.

**Thời lượng dự kiến:** 4 giờ làm việc, chưa tính thời gian chờ thành viên phản hồi. Đây là bước M0 trong [kế hoạch tổng](tv2-plan.md).

## Trình tự thực hiện

| Bước | Việc cần làm | Đầu ra | Dự kiến |
| --- | --- | --- | --- |
| 1. Chốt phạm vi | Xác định phần TV2: rạp, phòng, ghế, phim, thể loại, giá, combo, suất chiếu. TV2 làm B8–B10 sau backend | Danh sách việc nhận và phần phối hợp | 30 phút |
| 2. Phác thảo dữ liệu | Vẽ bảng và quan hệ TV2; bổ sung liên kết với user/booking. Phác thảo ba CSDL theo C2 và ghi người sở hữu từng nhóm bảng | ERD, khóa liên kết, thứ tự migration | 90 phút |
| 3. Rà hợp đồng API | Kiểm tra route, quyền, field bắt buộc/nullable, filter, phân trang và lỗi. Chuẩn bị JSON mẫu để frontend làm trước | Bản cập nhật hợp đồng API | 60 phút |
| 4. Đối chiếu với nhóm | TV1: auth/quyền; TV3: booking/giá/ghế; TV4 hoặc người làm frontend: dữ liệu màn hình cần | Các quyết định đã thống nhất và mục còn chờ | 45 phút |
| 5. Khóa đầu vào M1 | Rà mâu thuẫn, cập nhật tài liệu và xác định thứ tự viết migration | Checklist đủ để bắt đầu B1–B2 | 15 phút |

## Bước 1 Phạm vi đã chốt

| Nhóm việc | Phạm vi thực hiện |
| --- | --- |
| Làm trước | C2: ERD ba CSDL; B1–B7: dữ liệu, CRUD, giá, lịch chiếu, tìm kiếm và tối ưu; phần backend của B11: kiểm thử |
| Làm sau | B8–B10: frontend khách hàng/admin và chi tiết phim SSR vẫn do TV2 làm; phối hợp E2E B11 khi có màn hình |
| Phối hợp | TV1 cung cấp auth/quyền; TV3 thống nhất booking, giá và OpenAPI; TV4 cung cấp khung frontend, CI và triển khai |
| Ngoài phần TV2 triển khai | Auth, giữ ghế/đặt vé, thanh toán, gửi email/vé, thống kê và hạ tầng do các thành viên tương ứng phụ trách |

Giữ stack hiện có và các chức năng bắt buộc; không thêm Redis, công cụ tìm kiếm riêng, WebSocket hoặc cơ chế giá nâng cao trong scope hiện tại. Dự toán backend chưa gồm thời gian frontend làm sau.

## Bước 2 Bản phác thảo ERD

Đã có [tài liệu ERD ngắn gọn](tv2-data-design.md): sơ đồ lõi liên quan TV2, 11 entity sau chuẩn hóa, quan hệ chính và tổng quan CSDL thanh toán/thông báo. Phần liên kết TV1/TV3 vẫn cần chủ task xác nhận khi tích hợp.

## Bước 3 Hợp đồng API đã rà soát

- [Hợp đồng API](tv2-api-contract.md) có danh sách route/quyền, field response cho từng API public và DTO quản trị, body bắt buộc/nullable, filter/phân trang, lỗi và hành vi POST/PATCH/PUT/DELETE.
- [JSON mẫu](examples/tv2-api-examples.json) có response cho cả 9 API public, ví dụ tạo draft/mở bán suất và lỗi validation; có thể dùng để dựng dữ liệu giả trước khi có backend thật.
- PATCH giữ nguyên field bị bỏ qua, không áp lại default của POST; sơ đồ ghế tĩnh và trạng thái giữ/bán thuộc hai phần riêng.

Đã hoàn thành phần soạn và rà hợp đồng của bước 3. Các route chưa được implement; người dùng đã chốt phương án giá và khoảng dọn phòng, giao diện chung vẫn cần đối chiếu với nhóm.

## Thiết kế logic và vật lý sau ERD

Theo yêu cầu tiếp theo, đã chốt [mô hình logic TV2 v1](tv2-database-logical.md): 11 bảng, PK/AK/FK, phụ thuộc hàm và rà 1NF–3NF. Tách room_formats; giữ giá lịch sử theo suất và bỏ các giá trị có thể suy ra khỏi bảng gốc.

[Thiết kế vật lý](tv2-database-physical.md) ghi kiểu PostgreSQL, ràng buộc, dự toán dữ liệu/truy cập, 16 index từ khóa và 5 index thêm. Đây là thiết kế để triển khai/đo sau, chưa phải migration hoặc kết quả benchmark.

Phần TV2 không phụ thuộc bảng auth/booking nên có thể migrate độc lập. Chủ task tạo bảng thật và FK của mình sau khi bảng cha có; không tạo bảng giả giữ chỗ hoặc FK xuyên CSDL.

## Những điểm phải thống nhất

- **Với frontend:** route nào được gọi, JSON trả về, tên field, cách lọc và phân trang. Có mẫu danh sách phim, chi tiết suất, sơ đồ ghế và một response lỗi.
- **Với TV1:** cách lấy người dùng/vai trò/rạp từ request; admin làm gì, manager chỉ được thao tác rạp nào.
- **Với TV3:** ID ghế ổn định; ghế đôi bán theo một đơn vị; giá chốt lúc mở bán; tách sơ đồ ghế tĩnh khỏi trạng thái giữ/bán.
- **Về suất chiếu:** bốn trạng thái, điều kiện chuyển, chống trùng lịch và khoảng dọn phòng. Các giá trị đề xuất nằm trong [hợp đồng API](tv2-api-contract.md).

## Tài liệu bàn giao sau M0

1. Cập nhật [plan và scope](tv2-plan.md) nếu có thay đổi phân công.
2. [ERD dữ liệu](tv2-data-design.md): sơ đồ, entity, quan hệ, người phụ trách và thứ tự tạo bảng.
3. Cập nhật [hợp đồng API](tv2-api-contract.md): quyết định đã chốt, JSON mẫu và các mục còn chờ xác nhận.

## Khi nào xem là hoàn thành

- [x] Người dùng xác nhận làm backend trước, giữ B8–B10 cho giai đoạn sau (03/12/2026).
- [x] Có bản phác thảo ERD, danh sách entity/quan hệ và phạm vi triển khai từng thành viên.
- [ ] ERD và quyền sở hữu bảng được các thành viên liên quan xác nhận.
- [x] Đã chuẩn bị route, field và JSON mẫu cho frontend dựng dữ liệu giả.
- [ ] TV1/TV3 thống nhất giao diện auth, khóa liên kết, giá và ghế.
- [x] Chốt đầu vào thiết kế TV2 v1: giá, dọn phòng, khóa sơ đồ, trạng thái, lược đồ và khóa liên kết nội bộ.
- [ ] Giao điểm ngoài TV2 có phản hồi của chủ task và thời điểm tích hợp thống nhất.

Sau M0, thực hiện migration B1, seed B2 và kiểm tra theo [hướng dẫn M1](tv2-m1-run.md). Phần auth và booking được triển khai theo các task riêng.

## Tiến độ M0 ngày 03/12/2026

| Bước | Trạng thái |
| --- | --- |
| 1. Phạm vi | Đã xác nhận với người dùng; frontend vẫn thuộc TV2, làm sau |
| 2. Dữ liệu | Đã có ERD và bản logic TV2 v1 sau chuẩn hóa, 11 bảng và thiết kế vật lý/index; liên kết TV1/TV3 vẫn chờ đối chiếu |
| 3. API | Đã hoàn thành bản đề xuất: route/quyền, DTO, request, lỗi và JSON cho 9 API public + tạo/mở bán suất; chờ xác nhận chung ở bước 4 |
| 4. Đối chiếu | Người dùng xác nhận chưa có hợp đồng khác; chuẩn bị đề xuất để người dùng trao đổi, chưa ghi nhận đồng ý từ thành viên khác |
| 5. Khóa M1 | Đã chốt thiết kế TV2 v1 để làm B1; chưa đánh dấu toàn bộ M0 của nhóm hoàn thành |

### Nội dung mang trao đổi với nhóm

| Thành viên | Nội dung cần xác nhận |
| --- | --- |
| TV1 | UUID liên kết, `req.auth`, vai trò/rạp và middleware bảo vệ route |
| TV3 | Quy ước JSON/API, FK booking/ghế/combo, snapshot giá, transaction, schema payment/notification |
| TV4 | API client, các JSON mẫu, cache/filter và lịch tích hợp frontend |

Đầu vào trao đổi: [hợp đồng API](tv2-api-contract.md), [ERD](tv2-data-design.md), [JSON mẫu](examples/tv2-api-examples.json). Các quyết định phía thành viên khác vẫn ghi là đề xuất cho đến khi có phản hồi.

### Quyết định đã nhận từ người dùng

- Backend làm trước; B8–B10 vẫn do TV2 làm sau.
- Chưa có hợp đồng khác từ nhóm; soạn đề xuất để người dùng trao đổi.
- Chấp nhận khóa sơ đồ sau khi phòng từng mở bán, kể cả các suất đã kết thúc.
- Tự chuyển trạng thái suất theo giờ bằng job mỗi 30 giây.
- Chốt giá cố định theo rạp × định dạng × loại ghế, double tính cả cặp và giá chốt khi mở bán; không thêm giá cuối tuần/ngày lễ.
- Giữ khoảng dọn phòng cố định 15 phút.
