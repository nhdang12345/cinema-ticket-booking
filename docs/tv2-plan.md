# Kế hoạch và phạm vi backend TV2

TV2 xây dựng phần dữ liệu và API cho rạp, phim, bảng giá, combo và suất chiếu trong `services/api`. Mục tiêu là đủ cho các luồng thiết lập hệ thống, tìm phim và vận hành suất chiếu của đồ án, đồng thời cung cấp dữ liệu ổn định cho đặt vé và frontend.

Ngày 03/12/2026, người dùng xác nhận **làm backend trước; B8–B10 vẫn do mình thực hiện ở giai đoạn sau**. Chưa có hợp đồng khác từ TV1/TV3/TV4; các lựa chọn giao tiếp được soạn thành đề xuất để người dùng trao đổi với nhóm. Thiết kế TV2 đã chốt thành [mô hình logic v1](tv2-database-logical.md) và [kế hoạch vật lý/index](tv2-database-physical.md); [ERD](tv2-data-design.md) giữ bản tổng quan ngắn gọn.

## Căn cứ và ranh giới công việc

Thứ tự đối chiếu: [yêu cầu giảng viên](../REQUIREMENTS.md), [quy ước nhóm](../CONTRIBUTING.md), [phân công](../TASKS.md), [danh sách task chi tiết](../scripts/tasks.tsv). Nếu các tài liệu khác nhau, ghi nhận và thống nhất lại trước khi triển khai phần bị ảnh hưởng.

Kế hoạch bắt đầu từ khung Express/Knex và health check. M1 triển khai migration, seed và các test CSDL theo [hướng dẫn chạy](tv2-m1-run.md). API nghiệp vụ bắt đầu ở B3.

| Công việc | TV2 thực hiện | Ranh giới với thành viên khác |
| --- | --- | --- |
| C2, thiết kế CSDL | Vẽ ERD tổng thể cho ba CSDL; chủ trì thống nhất khóa, quan hệ và thứ tự migration | TV1 quyết định dữ liệu auth; TV3 quyết định booking, payment và notification. ERD tổng thể không đồng nghĩa TV2 viết mọi migration |
| B1–B2, CSDL catalog | Migration và seed các bảng do TV2 sở hữu trong `cinema_core` | Không truy vấn chéo `cinema_payment` hoặc `cinema_notification` |
| B3–B4, danh mục và giá | API cụm rạp, phòng, ghế, thể loại, phim, bảng giá, combo; hàm tính tiền ghế | TV3 tính tổng đơn, lưu giá lúc đặt, xử lý thanh toán và hoàn tiền |
| B5–B6, suất chiếu và tra cứu | Chống trùng lịch, trạng thái suất, tìm kiếm, lọc, phân trang, autocomplete | TV3 sở hữu giữ ghế và trạng thái ghế theo suất |
| B7, hiệu năng | Index, truy vấn, timeout CSDL lõi, số liệu `EXPLAIN ANALYZE` | TV4 sở hữu cấu hình triển khai và đo toàn hệ thống; phối hợp khi sửa cấu hình chung |
| B11, kiểm thử | Unit và integration của TV2; phối hợp E2E luồng 1 và 5 | TV4 dựng Playwright; E2E cần các màn hình tương ứng và auth của TV1 |
| C3, D1, hợp đồng API | Đề xuất và cung cấp schema, response mẫu, mô tả endpoint TV2 | TV3 chủ trì hợp đồng toàn hệ thống và pipeline OpenAPI/Swagger; TV2 cập nhật phần mình trong cùng PR |
| A6–A7, bảo mật | Áp dụng middleware, validation, kiểm tra phạm vi rạp vào mọi route TV2 cần bảo vệ | TV1 viết auth, `authorize`, `scopeToCinema`, xử lý lỗi và middleware bảo mật chung |
| E4, thống kê | Bàn giao khóa liên kết, ý nghĩa giá và sức chứa ghế | TV4 viết API báo cáo, TV3 cung cấp trạng thái booking/payment |

**B8–B10 vẫn thuộc TV2**, gồm frontend khách hàng, chi tiết phim SSR và các trang admin. Theo xác nhận ngày 03/12/2026, người dùng thực hiện các task này sau phần backend; không phân công lại trong đợt M0 này. Cần lập ngân sách frontend riêng trước khi triển khai, vì dự toán backend bên dưới chưa tính các màn hình hoặc đo CSR/SSR.

## Công nghệ và mức triển khai

| Thành phần | Lựa chọn | Mức đủ cho đồ án |
| --- | --- | --- |
| Runtime và ngôn ngữ | Node.js 22 trở lên, JavaScript ES Module | Dùng cấu trúc hiện có; không chuyển toàn repo sang TypeScript |
| HTTP | Express 5 | Router theo module, controller mỏng, service xử lý nghiệp vụ |
| CSDL | PostgreSQL 17, Knex 3 và `pg` | Một connection pool dùng chung trong service lõi; migration, seed, transaction và khóa hàng khi cần |
| Validation | Zod 4 | Schema request và response; whitelist trường được sửa, filter và sort |
| Tài liệu API | OpenAPI 3.1 sinh từ Zod | Dùng chung công cụ do TV3 thiết lập; không viết một hệ thống Swagger riêng |
| Kiểm thử | Vitest, Supertest, PostgreSQL test riêng | Test nghiệp vụ và API thật với PostgreSQL; không thay bằng SQLite hoặc chỉ mock truy vấn |
| Logging và cấu hình | Pino, request ID, env, error handler hiện có | Tái sử dụng khung và phối hợp TV1/TV4 khi cần thay đổi |
| Ảnh phim | URL ảnh hợp lệ, ảnh mẫu trong bộ dữ liệu | Không xây upload, kho ảnh hay xử lý video |
| Tìm kiếm | PostgreSQL, tìm chuỗi không phân biệt hoa thường | Autocomplete dùng lại API danh sách phim; chưa cần tìm gần đúng, bỏ dấu hay công cụ tìm kiếm riêng |

Các phiên bản major bám yêu cầu và khung repo; chỉ kiểm tra tương thích và khóa dependency khi bắt đầu cài/chạy. Không tự nâng đồng loạt dependency trong task nghiệp vụ. Riêng React Router đang là 7 trong repo nhưng yêu cầu ghi 8: TV4 cần xử lý hoặc xác nhận với giảng viên, không tự đổi trong phần backend TV2.

Tổ chức dưới `src/modules/`: `cinemas` chứa rạp, phòng và ghế; `movies` chứa phim và thể loại; `pricing` chứa bảng giá, combo và hàm tính tiền ghế; `showtimes` chứa lịch và trạng thái. Mỗi module có router, schema, service và README ngắn. Controller có thể tách thành file khi cần; chưa tạo repository interface, base CRUD framework hay dependency injection container.

### Phạm vi chức năng bắt buộc

| Nhóm | Đến mức nào là đủ | Điều kiện hoàn thành chính |
| --- | --- | --- |
| Cụm rạp và phòng | CRUD, ngừng sử dụng, địa chỉ/thành phố, các định dạng phòng hỗ trợ | Không xóa dữ liệu đang được tham chiếu; thao tác sai rạp bị chặn |
| Sơ đồ ghế | Lưới hàng/cột, khoảng trống, ghế thường/VIP/đôi; thay cả sơ đồ khi chưa dùng cho suất đã mở bán | Nhãn/vị trí không trùng; ghế đôi là một đơn vị bán cho hai người; không phá dữ liệu vé cũ |
| Phim và thể loại | CRUD, quan hệ nhiều thể loại, poster/trailer URL, thời lượng, ngày khởi chiếu | Validation đầy đủ; phim đang dùng trong suất mở bán không bị sửa thông tin làm sai lịch |
| Bảng giá | Giá VND cố định theo rạp × định dạng × loại ghế | Một cấu hình giá cho mỗi tổ hợp; thiếu giá thì không mở bán; có test hàm tính tiền ghế |
| Combo | CRUD combo toàn hệ thống, mô tả, ảnh, giá và cờ hoạt động | TV3 lấy giá server và lưu snapshot khi tạo đơn; không có quản lý kho |
| Suất chiếu | Một phim/phòng/giờ/định dạng; bốn trạng thái bắt buộc | Chống trùng cả khi request đồng thời; kiểm tra giá, ghế, phòng và định dạng trước mở bán |
| Tra cứu | Tìm phim, autocomplete, lọc rạp/ngày/định dạng/khung giờ, phân trang và sort | Không lộ bản nháp; kết hợp filter đúng; sort dùng whitelist |
| Bàn giao | Schema, ví dụ JSON, README module, kiểm thử và số liệu hiệu năng | Frontend và booking nối được theo hợp đồng; có bằng chứng phục vụ báo cáo |

Không đưa vào đợt này: Redis, Elasticsearch, message broker, service catalog riêng, WebSocket, dynamic pricing, khuyến mãi/điểm thưởng, lịch ngày lễ, quản lý tồn kho combo, trình vẽ phòng tự do, lập lịch tự động hàng loạt, upload ảnh, cổng thanh toán thật hoặc cơ chế audit riêng. API key/HMAC/token dịch vụ vẫn là yêu cầu chung của đồ án do các task tương ứng triển khai; bảng này không loại chúng khỏi dự án.

## Các giai đoạn và mốc hoàn thành

Ước lượng **36 giờ backend + 4 giờ dự phòng**, có tính cả test và tài liệu ở từng giai đoạn. Đây là dự toán khởi điểm, rà soát lại sau M1, chưa gồm B8–B10; cần cân lại nếu TV2 tiếp tục nhận toàn bộ frontend. Các tuần bám milestone trong `scripts/tasks.tsv`, không phải ngày lịch đã được ấn định.

| Mốc | Thời điểm | Công việc và thứ tự | Đầu ra để nghiệm thu | Giờ | Tiến độ theo giờ kế hoạch |
| --- | --- | --- | --- | --- | --- |
| M0 | Tuần 1 | Chốt scope → quyền sở hữu bảng → ERD ba CSDL → API, DTO, enum và quy tắc nghiệp vụ → ghi nhận frontend làm sau | ERD; bản hợp đồng được các bên liên quan thống nhất; thứ tự migration; frontend có JSON mẫu để mock | 4 | 4/36, khoảng 11% |
| M1 | Đầu tuần 2 | B1 migration → B2 seed → fixture test và kiểm tra FK | Tạo CSDL sạch và seed chạy được; có rạp/phòng/ghế/phim/giá/suất mẫu; không ghi chéo CSDL | 6 | 10/36, khoảng 28% |
| M2 | Cuối tuần 2 | B3 rạp/phòng/ghế → B4 phim/thể loại/giá/combo → phần tra cứu danh mục B6 | CRUD và public catalog nối được; quyền admin/manager được kiểm tra; test API và tính giá đi cùng code | 10 | 20/36, khoảng 56% |
| M3 | Tuần 3 | B5 lịch và trạng thái → snapshot giá khi mở bán → B6 đầy đủ filter suất/phim → nối TV3 | Tạo/mở bán suất; chặn trùng lịch đồng thời; lọc đúng; booking dùng được ghế và giá chuẩn | 8 | 28/36, khoảng 78% |
| M4 | Tuần 4 | B7 đo và tối ưu → B11 hoàn thiện kiểm thử/E2E → bàn giao báo cáo | Test trên PostgreSQL; bằng chứng luồng 1/5; OpenAPI khớp code; số đo và README đầy đủ | 8 | 36/36, 100% |
| Dự phòng | Cuối tuần 4 đến tuần 5 | Sửa lỗi tích hợp, hỗ trợ demo và cung cấp tư liệu cho R1 | Không dùng quỹ này để tự thêm tính năng mở rộng | 4 | Không tính như chức năng đã hoàn thành |

Tỉ lệ trên dùng để theo dõi ngân sách; chỉ đánh dấu mốc hoàn thành khi đầu ra đã kiểm chứng. Không tính API mới có route nhưng chưa có validation, quyền hạn hay test là đã xong.

### Thứ tự migration và dữ liệu mẫu

1. TV2 tạo 11 bảng: `cinemas`, `rooms`, `room_formats`, `seats`, `genres`, `movies`, `movie_genres`, `price_rules`, `combos`, `showtimes`, `showtime_prices`. Thứ tự chi tiết theo mô hình logic; formats không lưu mảng trong rooms.
2. TV1 tạo bảng auth của mình; FK từ người dùng đến rạp được thêm sau khi `cinemas` tồn tại. Dữ liệu catalog không cần phụ thuộc bảng người dùng để tránh vòng phụ thuộc.
3. TV3 tạo booking, booking items, giữ ghế và vé trong CSDL lõi sau các bảng được tham chiếu; migration payment/notification đặt tại service tương ứng.
4. Mỗi người sở hữu file migration của mình; thống nhất tên theo timestamp và thứ tự FK. Migration đã merge không sửa lịch sử mà thêm file mới.
5. Seed lần lượt catalog → tài khoản demo TV1 → booking/payment mẫu TV3 nếu cần. E6 đã thêm `services/api/scripts/start.sh` để migrate rồi seed khi `SEED_ON_START=true`. B2 phải bỏ qua catalog đã có dữ liệu, không xóa/ghi đè hoặc tạo thêm suất mỗi lần container restart.

Baseline repo và các điều chỉnh tích hợp ngày 04/12/2026 nằm trong [mini-plan M1](tv2-m1-mini-plan.md). Mô hình 11 bảng giữ nguyên; hợp đồng sort và hướng dẫn frontend đã đồng bộ với E1–E3.

B2 giữ quy mô trong task: 3 cụm rạp, khoảng 30 phim và 500 suất chiếu; mỗi rạp có ít nhất hai phòng, có đủ ba loại ghế và các định dạng demo. Lịch mẫu phân bố nhiều ngày, không trùng phòng, có giá và snapshot tương ứng. Dùng mốc ngày tương đối lúc tạo bộ demo để luôn có suất tương lai; test dùng thời gian cố định. Có dữ liệu trạng thái và dữ liệu phân trang/lọc; không cần bộ phim thật hoặc nhập dữ liệu từ bên ngoài.

### Cách chia nhánh và PR

Làm theo [CONTRIBUTING.md](../CONTRIBUTING.md). Nhánh theo task như `feature/B1-catalog-schema`, `feature/B3-cinemas-rooms`, `feature/B4-movies-pricing`, `feature/B5-showtimes`, `feature/B6-catalog-search`, `feature/B7-query-performance`, `feature/B11-catalog-tests`. Test đi trong PR tính năng; B11 hoàn thiện các ca tích hợp còn thiếu, không dồn toàn bộ test đến cuối.

Mỗi PR ghi task/issue, migration ảnh hưởng, thay đổi API, cách kiểm tra và bằng chứng liên quan. Không gộp auth, booking hoặc dashboard vào PR TV2. Không commit/push thay cho người khác hoặc bỏ qua review/CI theo quy ước nhóm.

## Các điểm bàn giao

| Đối tác | TV2 cung cấp | TV2 cần nhận | Hạn phụ thuộc |
| --- | --- | --- | --- |
| TV1 | ID rạp, cách tìm rạp từ room/showtime, ma trận quyền | Giao diện `req.auth`, middleware xác thực/phân quyền/phạm vi rạp và lỗi chung | Giao diện tại M0; chạy thật trước nghiệm thu M2 |
| TV3 | Ghế ổn định, giá theo suất, combo, trạng thái, schema TV2 và ví dụ | Schema booking/FK, quy tắc dùng transaction chung, công cụ OpenAPI và chính sách giữ/đặt ghế | Hợp đồng tại M0; tích hợp M3 |
| TV4 và người làm frontend | Route HTTP, field JSON, filter, ví dụ lỗi và dữ liệu mock; TV2 giữ B8–B10 để làm sau | API client, cách parse lỗi, cache key và route màn hình | Mock từ M0; dữ liệu thật từ M2/M3 |
| TV4 và người làm báo cáo | Ý nghĩa sức chứa, snapshot giá, dữ liệu mẫu, kết quả truy vấn | Cách chạy CI/Docker, fixture Playwright và môi trường đo | M1 cho setup; M4 cho số liệu |

Trong lúc chờ auth, có thể dùng actor giả trong test và phát triển module độc lập. Router production phải dùng middleware thật; không thêm chế độ bỏ qua auth qua header hay env để bàn giao tạm.

Nếu OpenAPI chung chưa xong, TV2 viết schema Zod và ví dụ theo hợp đồng trước; PR nghiệp vụ chỉ đạt tiêu chí tài liệu khi đã nối vào generator chung. Khi chưa có frontend cho E2E, ghi rõ phần API đã kiểm chứng và giữ B11/E2E còn mở.

## Tiêu chí hoàn thành và kiểm soát scope

- [ ] M0 ghi nhận thống nhất route, DTO, enum, giá, ghế đôi, quyền và người nhận các task frontend.
- [ ] Migration chạy trên CSDL sạch; rollback thử trên CSDL test; seed đáp ứng quy mô và quy tắc nghiệp vụ.
- [ ] Mỗi endpoint chính có ít nhất một ca thành công và một ca lỗi; có 401/403/404 cho route cần bảo vệ.
- [ ] Mỗi module hàm thuần/schema có ít nhất 8 trường hợp theo mục 3.2; tập trung vào tính giá, thời gian, trạng thái và validation.
- [ ] Có test đồng thời tạo suất trùng phòng; không chỉ kiểm tra bằng hai request tuần tự.
- [ ] Có test manager rạp A thao tác room/showtime rạp B và thay đổi `cinemaId`/`roomId` trong body.
- [ ] Có test ghế đôi, thay sơ đồ đang được sử dụng, thiếu giá, đổi bảng giá sau mở bán và truy cập draft qua public API.
- [ ] Test dùng `DATABASE_URL_TEST` trỏ CSDL riêng và dừng khi thiếu/sai đích; không dùng fallback sang CSDL dev cho thao tác reset. Cấu hình test hiện tại có fallback cần được sửa trong task thiết lập test.
- [ ] Nhóm đạt coverage `services/api` tối thiểu 60%; TV2 cung cấp coverage phần mình, không suy ra coverage toàn service từ riêng test TV2.
- [ ] Đo API danh sách với dữ liệu mẫu, hướng tới dưới 200 ms; lưu máy/môi trường, dữ liệu, số lần đo và `EXPLAIN ANALYZE` trước/sau. Không khẳng định đạt chỉ từ việc thêm index.
- [ ] `statement_timeout` áp dụng cho mọi connection trong pool; index bám filter/join thực tế, tránh N+1. Autocannon chỉ làm sau phần bắt buộc vì là mở rộng.
- [ ] Mục tiêu trạng thái ghế dưới 100 ms thuộc API TV3; TV2 hỗ trợ schema/index, không nhận kết quả của endpoint này làm thành tích riêng.
- [ ] README từng module có chức năng, endpoint, bảng và cách test; schema OpenAPI khớp implementation.
- [ ] Luồng 1 và 5 chạy được trên Docker Compose cùng nhóm; có tư liệu cho báo cáo và demo.

Khi vượt dự toán, ưu tiên hoàn thành các mục bắt buộc và giảm phần trang trí/tính năng mở rộng. Nếu vẫn thiếu thời gian, báo rõ task, số giờ còn lại và phụ thuộc cần điều chỉnh; không bỏ kiểm tra quyền, transaction, validation hoặc tự xem task frontend là ngoài trách nhiệm của nhóm.
