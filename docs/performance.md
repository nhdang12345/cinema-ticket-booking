### Lighthouse trang chủ (PageSpeed Insights, bản production trên Vercel)
Mobile và Desktop cho kết quả giống nhau.

| Chỉ số | Trước E10 phần 1 (07/12/2026) | Sau E10 phần 1 |
|---|---|---|
| Performance | 100 | |
| Accessibility | 100 | |
| Best Practices | 100 | |
| SEO | 82 | |
| FCP | 0.8 s | |
| LCP | 0.8 s | |
| TBT | 0 ms | |
| CLS | 0 | |
| Speed Index | 0.9 s | |

SEO 82 do 2 lỗi, sửa trong E10 phần 1:
- Thiếu `<meta name="description">` → thêm vào `apps/web/index.html`.
- `/robots.txt` trả về `index.html` (do rewrite SPA) → thêm `apps/web/public/robots.txt`.

Trang `/khong-ton-tai` dùng chung layout và chunk với trang chủ nên không đo riêng. Mục "Agentic Browsing" là nhóm thử nghiệm, không thuộc 4 nhóm điểm chính, bỏ qua.