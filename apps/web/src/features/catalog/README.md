# Catalog public · B8 · TV2

Các route khách hàng dùng API thật, không yêu cầu đăng nhập:

| Route web | Chức năng | API tương đối với base `/api` |
| --- | --- | --- |
| `/` | Hai khối phim đang chiếu, sắp chiếu | `GET /movies` |
| `/movies` | Danh sách phim, bộ lọc, phân trang và sắp xếp | `GET /movies`, `/genres`, `/cinemas` |
| `/showtimes` | Tìm lịch theo phim, rạp, ngày hoặc định dạng và đặt vé từng suất | `GET /showtimes`, `/cinemas`, `/movies` và `/movies/:id` |
| `/movies/:id` | Chi tiết phim SSR khi mở trực tiếp, trailer và nút Đặt vé | `GET /movies/:id` |
| `/movies/:id/book` | Chọn ngày, thành phố, rạp và suất của phim, có thanh tóm tắt | `GET /movies/:id`, `GET /showtimes?movieId=<id>` |

Từ trang chủ hoặc danh sách phim, thẻ phim mở chi tiết. Nút **Đặt vé** mở bộ chọn suất của phim đó. Khi khách bấm **Tiếp tục chọn ghế**, route `/booking/<showtimeId>` của TV3 nhận ID suất. Trang lịch chiếu chung cũng có đường dẫn thẳng đến route này.

## Dữ liệu và trạng thái

- `api.js` dùng API client chung, truyền AbortSignal; không thêm `/api` lần nữa. Danh sách rạp/thể loại đọc đủ các trang API cho dropdown. Lịch sử dụng movie/cinema/room từ DTO JOIN, không tải chi tiết từng suất.
- `hooks.js` dùng TanStack Query/query keys hiện có. `queries.js` là cấu hình query chung cho hook và route loader trong `loaders.js`: nạp trước khi trang mount, dùng cùng request/cache và giữ loading/error/retry ở trang. Cache rạp/thể loại đầy đủ tách khỏi response một trang; B10 cần cache quản trị riêng khi triển khai.
- `params.js` chỉ chuyển tiếp filter được API public hỗ trợ, từ chối query lặp và giá trị không hợp lệ trước khi tải kết quả. Sort dùng chuỗi `field:asc/desc` theo allowlist B6. `/showtimes` giữ phân trang server, mặc định 20 kết quả. Trang chờ ít nhất một tiêu chí tìm kiếm, hoặc đọc tiêu chí từ liên kết có sẵn, trước khi tải suất.
- `browse.js` lấy đủ các trang phim theo q/genre/sort rồi phân nhóm theo `releaseDate` và ngày Việt Nam. Thanh **Phim** chọn `view=now/upcoming` trên URL. Mỗi trang có tối đa 8 phim thuộc nhóm đang chọn. Khả năng đặt vé vẫn dựa trên suất on_sale tương lai.
- Thẻ danh sách hiển thị poster, tên, thể loại, thời lượng, ngày khởi chiếu và tóm tắt tối đa ba dòng. Tóm tắt có sẵn trong API danh sách.
- Khi mở trực tiếp trang chi tiết phim, HTML SSR nạp sẵn dữ liệu vào cache cho lượt hydrate.
- Bộ lọc, trang và sort lưu trên URL. Đổi nhóm phim, thể loại hoặc thứ tự sắp xếp đưa về trang 1. Thể loại và sắp xếp áp dụng khi đổi. Nhấn Enter trong ô tìm kiếm để áp dụng từ khóa.
- Form dùng `useForm` và `zodResolver` với schema trong `params.js`. Thanh lọc phim dùng register/Controller. Form lịch chiếu dùng `FormProvider/useFormContext` chia sẻ control và lỗi cho các trường con.
- Autocomplete debounce 300 ms và gọi `/movies?q=...&pageSize=8`. Dùng phím lên/xuống để chọn hoặc Escape để đóng gợi ý. Trên danh sách phim, Enter mở chi tiết phim đang chọn hoặc áp dụng từ khóa. Trên trang lịch chiếu, chọn phim gợi ý rồi nhấn **Tìm kiếm** để áp dụng cùng các tiêu chí khác.
- `search-state.js` là reducer thuần cho mở/đóng gợi ý, đổi từ khóa và điều hướng lựa chọn. React Hook Form giữ dữ liệu form; URL giữ filter đã áp dụng; TanStack Query giữ dữ liệu server. Không sao chép dữ liệu API vào reducer. Đây chưa phải Flux của toàn luồng đặt vé D8; B8 không có route action vì chưa ghi nghiệp vụ.
- Ngày/giờ theo `Asia/Ho_Chi_Minh`. `timeFrom/timeTo` cần có date và đủ hai đầu, không qua đêm; gồm đầu/bỏ cuối. Form cập nhật hai mốc trong cùng request. API không nhận q/genreId trên `/showtimes`.
- Có trạng thái tải, rỗng, lỗi/thử lại và poster dự phòng. Phân nhóm ngày khởi chiếu không khẳng định phim có suất hôm nay; phần đặt vé hiển thị lịch còn bán từ API. Không suy giá vé từ danh sách phim.
- Đổi nhóm hoặc trang phim dùng chung cache danh sách. Khi bộ lọc tạo truy vấn mới, phim và lịch chiếu giữ kết quả cũ bằng `placeholderData: keepPreviousData` và báo đang cập nhật. Tương tác với kết quả tạm được khóa đến khi truy vấn mới trả về. Thanh lọc đồng bộ từ URL trong cùng component để giữ focus.
- Bộ chọn suất đọc đủ trang của phim và suy ra các lựa chọn theo thứ tự ngày → thành phố → rạp → suất. Lựa chọn lưu trong URL để khôi phục khi tải lại hoặc quay về từ D8. Đổi một lựa chọn sẽ xóa các lựa chọn phụ thuộc. TV3 dùng ID suất để tải sơ đồ và trạng thái ghế, giữ ghế, tạo đơn và thanh toán.

## Chạy và kiểm tra

Đặt `VITE_API_URL=/api` trong `.env` gốc; PostgreSQL/API cần có catalog theo [runbook TV2](../../../../../docs/tv2/runbook.md). Từ gốc repo, mở hai terminal:

```powershell
npm.cmd run dev:api
npm.cmd run dev:web
```

Mở `/`, `/movies`, `/showtimes` tại origin Vite. API public chỉ trả suất on_sale còn ở tương lai; seed cũ có thể khiến lịch rỗng. Không reset dữ liệu dev để xử lý trạng thái này.

```powershell
npm.cmd test -w apps/web
npm.cmd run build -w apps/web
```

`test/catalog-params.test.js` kiểm tra allowlist, sort/phân trang, biên ngày/giờ và nhóm ngày Việt Nam. `test/CatalogPages.test.jsx` kiểm tra request/URL, phân trang, Back, tìm lịch theo tiêu chí, trạng thái tải/lỗi/rỗng, poster lỗi và gợi ý bàn phím. Component test dùng fetch fixture.

`test/catalog-loaders.test.jsx` kiểm tra loader dùng chung request/cache với trang, bỏ qua URL sai và giữ xử lý lỗi ở trang. `test/catalog-search-state.test.js` kiểm tra điều hướng bàn phím. Để kiểm tra bàn giao D8, mở lịch của một phim, chọn một suất và xác nhận màn hình chọn ghế tải đúng suất đó trên bản web đã tích hợp D8.

[Hợp đồng API](../../../../../docs/tv2/api.md) · [Schema CSDL](../../../../../docs/tv2/database.md)
