# B9 · So sánh CSR và SSR trên trang chi tiết phim

## Triển khai

Khi khách mở trực tiếp `/movies/:id`, web server lấy chi tiết phim từ API public, render trang React thành HTML và chèn dữ liệu phim đã escape vào thẻ JSON. Trình duyệt nạp dữ liệu đó vào TanStack Query trước khi hydrate, nên không truy vấn lại chi tiết ngay sau khi mở trang. HTML có tiêu đề, mô tả chia sẻ, nội dung phim và liên kết đặt vé. Khi điều hướng bên trong SPA, React Router tải route chi tiết và dùng cache theo luồng CSR thông thường.

ID sai hoặc phim không tồn tại trả HTTP 404. Nếu API gián đoạn, web trả HTTP 503 cùng khung SPA để trình duyệt có thể tải lại dữ liệu. Server dùng một cache React Query riêng cho mỗi request và gọi duy nhất endpoint public trên API origin đã cấu hình. Quy trình SSR không đọc cookie phiên và không truy cập CSDL.

## Số liệu đưa vào báo cáo

Đo ngày **27/12/2026** trên bản build production chạy bằng Vite Preview tại máy local Windows, Intel Core i7-11800H và Node.js 24.11.1. Dữ liệu **Free Guy** lấy từ API local chạy Docker với PostgreSQL. Chrome headless 159.0.8154.113, cửa sổ 1280 × 800, CPU trình duyệt giảm tốc 4×, mạng local không giới hạn tốc độ. Chặn tài nguyên ngoài origin, gồm poster từ Internet, để độ trễ CDN không chi phối kết quả.

Mỗi chế độ có một lượt khởi động, sau đó đo 10 lượt bằng browser context mới và luân phiên đổi thứ tự CSR/SSR giữa các cặp. Hai chế độ dùng cùng build, phim, API và viewport. Bảng ghi trung vị tính từ lúc bắt đầu điều hướng.

| Chỉ số | CSR (ms) | SSR (ms) | Chênh lệch SSR so với CSR |
| --- | ---: | ---: | ---: |
| TTFB · Byte HTML đầu tiên | 5,0 | 15,2 | +10,2 ms |
| FCP · Nội dung đầu tiên được vẽ | 424 | 272 | −152 ms |
| Tên phim xuất hiện trong DOM | 813,3 | 68,3 | −745,0 ms |
| LCP · Nội dung lớn nhất được vẽ | 868 | 272 | −596 ms |

**Kết luận.** SSR chờ API và render trước khi gửi HTML, nên TTFB tăng 10,2 ms. Đổi lại, tên phim có sẵn sớm hơn 745 ms và LCP giảm khoảng 69% trong lần đo này. CSR gửi khung HTML nhanh rồi chờ bundle và request chi tiết từ trình duyệt. Mỗi lượt CSR có một request chi tiết từ trình duyệt, còn mỗi lượt SSR chỉ lấy chi tiết một lần ở server. Các số này dùng để so sánh lượt mở trực tiếp trong điều kiện local đã nêu. Độ trễ và LCP trên production còn phụ thuộc mạng, poster và thời gian khởi động server.

## Cách kiểm chứng và đo lại

Khởi động API local ở cổng 4000 với dữ liệu đã seed. Từ gốc repo, mở terminal thứ nhất:

```powershell
$env:VITE_API_URL = '/api'
npm.cmd run build -w apps/web
npm.cmd run preview -w apps/web -- --port 4178
```

Trong terminal thứ hai, dùng Chrome đã cài hoặc bỏ biến `B9_BROWSER_CHANNEL` để dùng Chromium do Playwright quản lý:

```powershell
$env:B9_BROWSER_CHANNEL = 'chrome'
node scripts/benchmark-movie-ssr.js http://localhost:4178 93000000-0000-4000-8000-000000000009 10
```

Nếu dùng bộ mẫu khác, thay đối số ID bằng ID từ `GET /api/movies`. Công cụ in trung vị và từng mẫu dạng JSON, đồng thời kiểm tra trạng thái HTML, số request chi tiết và lỗi JavaScript trình duyệt.

Để demo, mở cùng URL ở hai chế độ bằng **View Source**. URL mặc định có `h1` và nội dung phim trong HTML. URL kèm `?render=csr` chỉ có khung SPA và cần JavaScript để dựng nội dung. Mở lại bản SSR bình thường, bấm **Đặt vé** và kiểm tra router chuyển sang `/movies/:id/book`.
