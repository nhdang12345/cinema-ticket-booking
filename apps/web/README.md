# apps/web – SPA React (TV4 phụ trách khung)

React 19 + Vite, React Router 7 (Data Router), TanStack Query 5, Tailwind CSS 4.

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

## Quy ước

- Mỗi trang một file trong `src/pages/`, khai báo route trong `src/router.jsx` bằng `lazy`.
- Định dạng tiền, ngày, giờ chỉ dùng hàm trong `src/lib/format.js`.
- Access token chỉ giữ trong bộ nhớ (không dùng localStorage).
- Biến `VITE_*` lộ ra phía client: không đặt bí mật.

## Thư mục gợi ý

```
src/
  pages/        # mỗi người thêm trang của miền mình
  components/   # component dùng chung (TV4)
  features/     # auth (TV1), catalog (TV2), booking (TV3), dashboard (TV4)
  lib/          # api client, format
```
