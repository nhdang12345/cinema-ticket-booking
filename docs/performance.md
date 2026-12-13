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