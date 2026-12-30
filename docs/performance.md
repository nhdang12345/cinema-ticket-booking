# Hiệu năng

## Frontend (E10)

### Kích thước bundle (gzip)

| Chunk | Trước | Sau |
|---|---|---|
| `index` | 151.44 kB | 17.20 kB |
| `react` | – | 101.00 kB |
| `ui` | – | 25.15 kB |
| `query` | – | 8.83 kB |
| **Tổng JS ban đầu** | **151.44 kB** | **152.18 kB** |

Tổng gần như không đổi và dưới mục tiêu 250 KB. Tách chunk giúp trình duyệt giữ cache
thư viện khi chỉ code ứng dụng thay đổi.

### Lighthouse trang chủ cuối kỳ (PageSpeed Insights, bản production trên Vercel)

Mục tiêu của đề: Performance trên desktop từ 80 trở lên. **Đạt: 100.**

| Chỉ số (trung vị) | Mobile trước | Mobile sau | Desktop trước | Desktop sau |
|---|---|---|---|---|
| Performance | 79 | **87** | 95 | **100** |
| Accessibility | 100 | 100 | 100 | 100 |
| Best Practices | 96 | 96 | 96 | 96 |
| SEO | 100 | 100 | 100 | 100 |
| FCP | 0.9 s | 0.9 s | 0.2 s | 0.2 s |
| LCP | 3.2 s | 4.1 s | 0.7–0.8 s | 0.8 s |
| TBT | 0 ms | 0 ms | 0 ms | 0 ms |
| CLS | **0.286** | **0** | **0.128** | **0** |
| Speed Index | 1.2 s | 1.0 s | 0.4–0.5 s | 0.3 s |

- Đo ngày 28/12/2026 bằng Lighthouse 13.9.0, với 10 phim có poster thật. Mỗi cột đo 3 lần, riêng
  "Desktop trước" có 2 lần hợp lệ (một lần PageSpeed báo lỗi `NO_FCP` nên bỏ).
- Điểm Performance từng lần: Mobile trước 81, 78, 79; Mobile sau 93, 87, 85; Desktop trước 95, 95;
  Desktop sau 100, 100, 99.
- Nguyên nhân CLS: khối "Phim sắp chiếu" hiện sớm rồi bị đẩy xuống khi danh sách phim về. Cách sửa:
  hiện khung chờ có đúng kích thước nội dung.
- Hạn chế: LCP mobile sau khi sửa dao động 3.3–4.5 s (trước đó 2.9–3.3 s) trong điều kiện giả lập
  4G chậm, cao hơn mức tốt 2.5 s. Poster lấy ảnh gốc từ máy chủ ngoài, chưa có bản thu nhỏ cho điện
  thoại. Hướng cải thiện: phục vụ poster nhiều kích thước bằng `srcset`.

### Lighthouse trang chủ trong E10 (07/12/2026)

Số đo khi trang chủ chưa có danh sách phim và poster như hiện nay, giữ lại để so sánh trước và sau E10.

| Chỉ số | Trước (Mobile) | Sau (Mobile) | Sau (Desktop) |
|---|---|---|---|
| Performance | 100 | 100 | 100 |
| Accessibility | 100 | 100 | 100 |
| Best Practices | 100 | 100 | 100 |
| SEO | **82** | **100** | 100 |
| FCP | 0.8 s | 0.8 s | 0.2 s |
| LCP | 0.8 s | 0.8 s | 0.2 s |
| TBT | 0 ms | 0 ms | 0 ms |
| CLS | 0 | 0 | 0 |
| Speed Index | 0.9 s | 2.2 s | 0.6 s |

- Trước: đo ngày 07/12/2026, trước E10 phần 1. Sau: đo ngày 07/12/2026, sau khi merge tách chunk, meta description, robots.txt và khôi phục meta viewport.
- SEO 82 → 100 nhờ thêm `<meta name="description">` và `public/robots.txt` (trước đó `/robots.txt` bị rewrite SPA trả về `index.html`).
- Speed Index mobile dao động giữa các lần đo do PageSpeed chạy trên máy chủ dùng chung; vẫn ở mức tốt (dưới 3.4 s).
- Trang `/khong-ton-tai` dùng chung layout và chunk với trang chủ nên không đo riêng. Mục "Agentic Browsing" là nhóm thử nghiệm, bỏ qua.

## Hiệu năng backend (B7)

Phần trên do TV4 đo cho frontend (bundle, code splitting, Lighthouse). Hiệu năng
CSDL catalog và suất chiếu do TV2 kiểm chứng trong
[docs/tv2/performance.md](tv2/performance.md): `EXPLAIN ANALYZE`, index, phân trang,
chống N+1, connection pool và `statement_timeout`.

| Phạm vi | Kết quả chính | Tài liệu | Phụ trách |
|---|---|---|---|
| Frontend | Chunk `index` 151.44 → 17.20 kB gzip nhờ tách vendor (react, ui, query) để cache lâu dài; Lighthouse desktop cuối kỳ: Performance 100 | file này | TV4 |
| API danh sách (dữ liệu mẫu) | P95 cao nhất 8.50 ms, mục tiêu < 200 ms | [docs/tv2/performance.md](tv2/performance.md) | TV2 |
| API danh sách (50 000 suất) | P95 cao nhất 24.81 ms; số query không tăng theo pageSize | [docs/tv2/performance.md](tv2/performance.md) | TV2 |

Số đo backend là đo local tuần tự (loopback, không qua proxy Render/Vercel, không tải
đồng thời), ngày 11/12/2026. API trạng thái ghế (mục tiêu < 100 ms) không thuộc B7, kết quả
đo nằm ở mục [Đo tải API (E11)](#đo-tải-api-e11).

Lighthouse đã được đo lại trên production ngày 28/12/2026, xem phần đầu tài liệu.

## Đo tải API (E11)

Đo bằng autocannon trên Docker Compose với dữ liệu mẫu, mỗi mức 10 giây sau 2 giây làm nóng.
Máy đo: 12th Gen Intel(R) Core(TM) i5-12450HX, RAM 12 GB, Windows, ngày 26/12/2026. Rate limit được nâng bằng
`docker-compose.perf.yml`. Chạy lại bằng `npm run perf:load`.

| API | Kết nối | Request/giây | P50 (ms) | P97.5 (ms) | P99 (ms) | Lỗi | Mục tiêu P97.5 | Kết quả |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lịch chiếu | 10 | 545 | 17 | 27 | 33 | 0 | < 200 ms | Đạt |
| Lịch chiếu | 50 | 641 | 75 | 97 | 109 | 0 | < 200 ms | Đạt |
| Lịch chiếu theo rạp | 10 | 584 | 16 | 30 | 34 | 0 | < 200 ms | Đạt |
| Lịch chiếu theo rạp | 50 | 611 | 77 | 135 | 204 | 0 | < 200 ms | Đạt |
| Trạng thái ghế | 10 | 545 | 17 | 26 | 29 | 0 | < 100 ms | Đạt |
| Trạng thái ghế | 50 | 576 | 83 | 110 | 114 | 0 | < 100 ms | Không đạt |

- Ở 10 kết nối, cả ba API đều dưới mục tiêu và không có lỗi.
- Từ 10 lên 50 kết nối, thông lượng gần như không tăng (khoảng 550–640 request/giây), nên
  độ trễ tăng chủ yếu do request phải xếp hàng. Ở mức này, API trạng thái ghế có P97.5 là
  110 ms, cao hơn mục tiêu 100 ms.
- Bộ tạo tải, API và PostgreSQL chạy chung một máy, API chỉ có một tiến trình, nên số đo
  không đại diện cho production.