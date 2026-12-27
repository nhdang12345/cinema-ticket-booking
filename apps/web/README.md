# apps/web – SPA React (TV4 phụ trách khung)

React 19.2.7 trở lên + Vite, React Router 8 (Data Router), TanStack Query 5, Tailwind CSS 4. Dùng Node.js 22 LTS từ 22.22.2 theo runbook.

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

## Catalog khách hàng · B8

`/` hiển thị hai nhóm phim đang chiếu và sắp chiếu. Chọn nhóm ở menu **Phim** để mở `/movies` với tìm kiếm gợi ý, lọc thể loại, sắp xếp và tối đa 8 phim mỗi trang. Từ trang chi tiết phim, **Đặt vé** mở bộ chọn ngày, thành phố, rạp và suất. Nút **Tiếp tục chọn ghế** mở `/booking/<showtimeId>` của TV3. `/showtimes` là lịch chiếu chung theo rạp và ngày. [Catalog và cách kiểm tra](src/features/catalog/README.md)

Các trang gọi API qua `VITE_API_URL=/api`. Form dùng React Hook Form và Zod. Route loader và component dùng chung cache TanStack Query. `/movies/:id` hiển thị chi tiết bằng CSR; SSR và số đo thuộc B9.

Sau khi cập nhật lockfile, chạy `npm.cmd ci` ở gốc repo. Để kiểm tra điều hướng từ một suất tới màn hình chọn ghế, chạy cùng bản web đã tích hợp D8 của TV3.

## Thư mục gợi ý

```
src/
  pages/        # mỗi người thêm trang của miền mình
  components/   # component dùng chung (TV4)
  features/     # auth (TV1), catalog (TV2), booking (TV3), dashboard (TV4)
  lib/          # api client, format
```
