### Lighthouse trang chủ (PageSpeed Insights, bản production trên Vercel)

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
| Frontend | Chunk `index` 151.44 → 17.20 kB gzip nhờ tách vendor (react, ui, query) để cache lâu dài; Lighthouse 100 ở cả 4 nhóm | file này | TV4 |
| API danh sách (dữ liệu mẫu) | P95 cao nhất 8.50 ms, mục tiêu < 200 ms | [docs/tv2/performance.md](tv2/performance.md) | TV2 |
| API danh sách (50 000 suất) | P95 cao nhất 24.81 ms; số query không tăng theo pageSize | [docs/tv2/performance.md](tv2/performance.md) | TV2 |

Số đo backend là đo local tuần tự (loopback, không qua proxy Render/Vercel, không tải
đồng thời), ngày 11/12/2026. Mục tiêu API trạng thái ghế < 100 ms thuộc phần đặt vé
của TV3, chưa nằm trong B7.

Cuối kỳ sẽ đo lại Lighthouse trên production khi đã đủ luồng đặt vé và tổng hợp cả
hai phần vào báo cáo.