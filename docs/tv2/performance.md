# Hiệu năng CSDL catalog và suất chiếu · B7

## Phạm vi và trạng thái

Theo mục 3.3 và 4.1 của [yêu cầu đồ án](../../REQUIREMENTS.md), cần kiểm chứng index, phân trang, chống N+1, connection pool và `statement_timeout`, kèm số đo `EXPLAIN ANALYZE`. Mục tiêu API danh sách với dữ liệu mẫu là dưới 200 ms. Trạng thái ghế động thuộc TV3; sơ đồ tĩnh của TV2 không đại diện cho mục tiêu API trạng thái ghế dưới 100 ms.

Đã kiểm chứng B7 local ngày **11/12/2026** trên hai quy mô dữ liệu. P95 cao nhất của API danh sách ở dữ liệu mẫu là **8,50 ms** qua hai lượt đo, dưới mục tiêu 200 ms; ở 50.000 suất, giá trị cao nhất của hai lượt đo riêng là **24,81 ms**. Giữ nguyên 21 index B1, batch/JOIN/EXISTS B4–B6 và timeout 5 giây: chưa cần index hoặc migration bổ sung cho phạm vi hiện tại. Các kết quả này không khẳng định hiệu năng production hoặc dưới tải đồng thời.

[Dữ liệu kết quả và plan đã ghi nhận](performance-results.json) chứa metadata, checksum source, query count, thời gian HTTP và các SQL/bindings/cây plan tiêu biểu để đối chiếu báo cáo. Các lượt dùng cùng source phục vụ API; B7 thêm công cụ đo, kiểm thử và bằng chứng kỹ thuật, không thay đổi hợp đồng API hoặc query/schema production.

## Chạy lại phép đo

Từ gốc repo, PostgreSQL phải sẵn sàng và `DATABASE_URL_TEST` phải trỏ tới `cinema_test` theo [runbook](runbook.md). Không chạy benchmark đồng thời với test/coverage hoặc tác vụ tải nặng khác trên cùng PostgreSQL.

```powershell
npm.cmd run perf:catalog -w services/api -- --scale 1 --output coverage/b7/baseline-demo.json
npm.cmd run perf:catalog -w services/api -- --scale 100 --output coverage/b7/baseline-scale100.json
```

Mỗi lượt kiểm tra database, tạo schema `tv2_b7_<UUID>`, chạy migration và nạp fixture trong schema đó; server chỉ lắng nghe trên loopback ở cổng ngẫu nhiên. Cuối lượt, công cụ đóng server/pool và xóa đúng schema vừa tạo, kể cả khi phép đo lỗi. Không chạy reset catalog hoặc migration vào schema `public`. Nếu process bị buộc dừng, schema tạm có thể còn lại; cần xác minh tên/schema trước khi dọn riêng.

`--scale` nhận 1, 10 hoặc 100. Scale 1 lấy nguyên dữ liệu B2: 3 rạp, 30 phim, 500 suất và 480 đơn vị ghế. Scale 100 lặp 100 bản độc lập, đổi ID/FK và tên thể loại để giữ constraint: 300 rạp, 3.000 phim, 50.000 suất, 48.000 đơn vị ghế. Đây là dữ liệu tổng hợp tăng số rạp/phòng, không mô phỏng lịch sử dài hơn trên cùng một phòng. Không dùng nó để khẳng định hiệu năng ở mọi phân bố dữ liệu production.

Fixture và đồng hồ request cố định tại `2030-01-10T05:30:00Z`. Callback đồng hồ vẫn thực hiện một round trip SQL với mốc cố định thay cho `clock_timestamp()`, giúp count và rows lặp lại cùng điều kiện. Không khởi động job chuyển trạng thái hoặc tích hợp JWT/booking trong benchmark.

Report ghi đường dẫn được tính từ workspace `services/api`; hai lệnh trên tạo file trong `services/api/coverage/b7/`, đã được Git bỏ qua. Các file là kết quả kỹ thuật, gồm fixture, SQL/bindings, phiên bản PostgreSQL/Node, cấu hình, thông tin máy, revision, trạng thái working tree, checksum source, index và migration. Không chứa connection string hoặc dữ liệu người dùng thật. Khi chạy coverage, thư mục coverage có thể được tạo lại; lưu bản kết quả cần giữ trước khi chạy coverage.

## Các đường truy vấn và cách đọc

| Phép đo | Dữ liệu kiểm tra |
| --- | --- |
| GET `/api/movies` | Count, rows, phân trang/sort mặc định và batch thể loại |
| Phim theo q/thể loại | Tìm chuỗi con không phân biệt hoa thường và EXISTS thể loại |
| Phim theo rạp/ngày/format | EXISTS suất còn bán, count/rows và batch thể loại |
| GET `/api/showtimes` | Lịch public, JOIN phim/phòng/rạp, count/rows và sort |
| Suất theo rạp/ngày/format hoặc phim | Điều kiện lọc và khả năng sử dụng index hiện có |
| Sơ đồ tĩnh và chi tiết suất | Đọc ghế theo phòng và giá snapshot theo suất |
| Kiểm tra trùng phòng | Gọi service tạo lịch trùng thật, chờ 409 và rollback trước INSERT |

Mỗi case có 3 lượt warm-up và 15 lượt tuần tự để ghi median/p95/max, dùng pool một connection để giảm biến động giữa các lượt. Thời gian HTTP đo từ client loopback đến khi đọc xong JSON, gồm middleware, truy vấn và serialize/parse; không gồm TLS, proxy triển khai hay tải đồng thời. Case `kind: service` đo cả thao tác service và transaction, không so trực tiếp với ngưỡng HTTP 200 ms. Với 15 mẫu, p95 theo nearest-rank trùng mẫu lớn nhất; đây là phép đo cục bộ, không phải kiểm thử tải.

Sau phép đo thời gian, công cụ bắt SQL/bindings từ request thực tế rồi replay từng SELECT bằng `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` 5 lần. `plans[].executionMs` là thời gian trong PostgreSQL, **không phải** thời gian HTTP. `representativePlan` lấy lượt có execution time ở giữa; xem loại scan/join/sort, actual rows/loops, rows removed và shared buffers trong cây plan. Không ép `enable_seqscan=off`; sequential scan có thể hợp lý với bảng nhỏ.

`queryCount` là số lệnh trên một thao tác; ở case kiểm tra trùng lịch, nó gồm cả BEGIN/ROLLBACK. Chỉ SELECT được EXPLAIN, gồm cả SELECT lấy khóa; các khóa replay được giải phóng sau mỗi statement trong schema riêng. `noNPlusOne` so số query khi pageSize tăng từ 1 lên 100, đồng thời xác nhận số dòng trả về thực sự tăng. Công cụ báo lỗi nếu số query tăng theo kích thước trang. Test B6 hiện có vẫn bảo vệ batch thể loại và việc không tải giá riêng cho từng dòng suất.

## Kết quả trước/sau kiểm chứng

Môi trường: Windows x64, Intel Core i7-11800H, RAM khoảng 16 GiB, Node **24.11.1**, PostgreSQL **17.12** qua Docker, `shared_buffers=128MB`, `effective_cache_size=4GB`, timeout 5 giây. CI của repo dùng Node 22; kết quả dưới đây là kiểm tra local trên Node 24.

Giữ nguyên máy, scale, fixture/đồng hồ, tham số, statistics (`ANALYZE` sau nạp dữ liệu), warm-up và số lần lặp. Baseline được ghi lúc 19:19–19:20; lượt xác nhận lúc 19:26 và 19:29 cùng ngày theo UTC+7. Revision nền là `2b15aa6`; checksum xác nhận code benchmark, seed, DB config và service/filter giống nhau giữa các lượt. **Không có thay đổi query/index giữa trước và sau**, vì baseline đã đáp ứng yêu cầu; chênh lệch là dao động giữa các lần chạy, không được diễn giải thành mức tăng tốc do B7.

P95 dưới đây tính bằng ms; median và các kết quả chưa làm tròn nằm trong JSON đính kèm. Nhãn filter dùng đúng UUID/ngày/format trong trường `name` của từng case ở JSON.

| Case | Query/thao tác | Scale 1 trước | Scale 1 sau | Scale 100 trước | Scale 100 sau |
| --- | --- | --- | --- | --- | --- |
| Phim, pageSize 20 | 3 | 8,00 | 8,05 | 8,37 | 11,39 |
| Phim theo q/thể loại | 3 | 7,58 | 5,69 | 6,02 | 7,36 |
| Phim theo rạp/ngày/2D | 4 | 8,50 | 7,24 | 8,25 | 7,13 |
| Suất, pageSize 20 | 3 | 7,04 | 6,79 | 22,39 | 24,81 |
| Suất theo rạp/ngày/2D | 3 | 7,98 | 6,19 | 6,18 | 7,36 |
| Suất theo phim | 3 | 6,59 | 6,47 | 6,87 | 6,33 |
| Sơ đồ tĩnh | 2 | 5,03 | 5,23 | 7,38 | 6,07 |
| Chi tiết suất/giá snapshot | 2 | 3,73 | 3,89 | 3,71 | 3,63 |
| Service kiểm tra trùng lịch | 7, gồm BEGIN/ROLLBACK | 4,58 | 4,31 | 5,25 | 5,56 |

Một lượt xác nhận scale 100 trùng với test/build trên máy có p95 `/showtimes` **58,78 ms**; không dùng lượt đó để so sánh trong bảng. Đã chạy lại riêng để lấy cột cuối. Điều này minh họa ảnh hưởng của tải nền; benchmark không đặt assertion thời gian để tránh test CI phụ thuộc tốc độ máy.

### EXPLAIN và quyết định index

Các SELECT tiêu biểu trên scale 100; thời gian là **median execution time trong PostgreSQL**, buffer là shared hit/read ở root plan đại diện. Buffer ở root là tổng của cây con, không cộng tiếp các node con.

| SELECT | Trước → sau (ms) | Shared hit/read, hai lượt | Plan và quyết định |
| --- | --- | --- | --- |
| Rows phim mặc định | 0,041 → 0,057 | 3/0 | `movies_release_id_idx` phục vụ sort/limit, giữ nguyên |
| Count phim theo rạp/ngày/2D | 0,141 → 0,155 | 26/0 | Dùng khóa rạp/phòng và `showtimes_room_start_idx`; EXISTS không nhân bản phim |
| Count suất public không filter | 18,767 → 18,737 | 855/0 | Seq Scan 50.000 suất, lấy 34.000 dòng rồi hash join; đây là phần tốn thời gian chính |
| Rows suất public không filter | 0,288 → 0,271 | 158/0 | `showtimes_status_start_idx` lấy 20 dòng với nested loop/memoize theo PK |
| Rows suất theo rạp/ngày/2D | 0,121 → 0,116 | 20/0 | `showtimes_room_start_idx` thu hẹp theo phòng/giờ, không cần index trùng chức năng |
| Ghế theo phòng | 0,041 → 0,041 | 3/0 | UNIQUE `(room_id, row_index, column_index)` phục vụ cả lọc và thứ tự |
| Giá snapshot theo suất | 0,033 → 0,030 | 4/0 | PK `showtime_prices` phục vụ truy vấn theo suất |
| Kiểm tra khoảng lịch trùng | 0,041 → 0,037 | 5/0 | `showtimes_room_start_idx`; service trả 409 và rollback trước INSERT |

Count suất toàn bộ chọn Seq Scan khi 68% số dòng khớp là hợp lý; rows và các truy vấn lọc vẫn dùng index. Không ép planner, thêm index bao phủ lớn hoặc thêm extension chỉ để đổi tên loại scan. Exact count vẫn tăng theo dữ liệu: cần đo lại nếu quy mô/phân bố hoặc tải thay đổi đáng kể. Truy vấn lọc theo phim trong raw report cũng dùng `showtimes_movie_start_idx`.

Giữ nguyên khóa/transaction, snapshot, phân trang, ngày Việt Nam và scope theo rạp. B7 không làm thay API hoặc cần migration. Nếu một lần tối ưu sau này thêm index, dùng migration riêng có down, đo cả read và chi phí ghi/lưu trữ. Giữ baseline riêng và chạy lại với `--output coverage/b7/after-demo.json`/`after-scale100.json`; tên schema ngẫu nhiên không phải thay đổi index.

### Chống N+1

Hai lượt ở mỗi scale cho cùng số query. Khi pageSize tăng từ 1 lên 100, số dòng thực sự tăng:

| Danh sách có filter 2D | Scale 1: dòng | Scale 100: dòng | Số query trước → sau tăng pageSize |
| --- | --- | --- | --- |
| Phim | 1 → 30 | 1 → 100 | 4 → 4 |
| Suất | 1 → 100 | 1 → 100 | 3 → 3 |

Số query gồm một round trip đồng hồ cho filter suất; thể loại được tải bằng một batch cho cả trang. Test B6 xác nhận danh sách suất không tải `showtime_prices` theo từng dòng. Không cần viết lại các đường batch/JOIN/EXISTS đã có.

## Kiểm chứng chức năng và timeout

```powershell
npm.cmd test -w services/api
npm.cmd run test:db -w services/api
npm.cmd run test:coverage -w services/api
npm.cmd run openapi:check:b3 -w services/api
npm.cmd run openapi:check:b4 -w services/api
npm.cmd run openapi:check:b5 -w services/api
```

`test/database/statement-timeout.test.js` kiểm tra timeout 5 giây trên connection thật; rút ngắn timeout bằng SET LOCAL trong transaction test để xác nhận mã hủy `57014`, transaction bị abort, rollback phục hồi cùng backend và trả timeout về mặc định. Test khác kiểm tra SET LOCAL cũng hết hiệu lực sau commit. Không thay timeout production hoặc làm suite chờ 5 giây cho mỗi ca.

Kết quả local ngày 11/12/2026: **611 test API pass**, gồm unit/HTTP và PostgreSQL (có cả 3 test timeout mới). Coverage toàn API: statements **96,31%**, branches **95,43%**, functions **96,49%**, lines **96,81%**; tất cả vượt ngưỡng 60%. Các ca filter/phân trang, scope, snapshot và cạnh tranh khóa hiện có tiếp tục pass. OpenAPI B3/B4/B5 khớp generator; toàn bộ test workspace và build frontend đạt, `npm audit --audit-level=high` báo 0 lỗ hổng. `npm run lint` exit 0 nhưng workspace chưa khai báo lint script, nên chưa có kiểm tra style tự động qua lệnh này.

Đã xác minh schema benchmark được dọn hết sau các lượt đo. CI/review chỉ được xác nhận sau khi mở PR. Việc đo catalog không thay kiểm thử JWT thật, caller booking hoặc E2E Docker Compose khi các phần đó được tích hợp; E2E nghiệp vụ TV2 tiếp tục thuộc B11 khi frontend sẵn sàng.
