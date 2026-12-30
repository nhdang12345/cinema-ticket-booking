# Dashboard báo cáo · E5 · TV4

Trang `/admin` cho admin và quản lý rạp: doanh thu, số vé, doanh thu combo, tỉ lệ lấp đầy, biểu đồ theo ngày, top phim và bảng theo rạp. Trang chỉ đọc dữ liệu từ API, không ghi.

| File | Vai trò |
| --- | --- |
| `api.js` | Gọi bốn endpoint `/admin/reports/*` |
| `hooks.js` | `useReportFilters` đọc bộ lọc từ URL, `useReport` tải dữ liệu bằng TanStack Query |
| `ReportFilters.jsx` | Chọn 7, 30, 90 ngày và rạp (chỉ admin) |
| `KpiCards.jsx`, `RevenueChart.jsx`, `RankingTable.jsx` | Thẻ số liệu, biểu đồ Recharts, bảng xếp hạng phim hoặc rạp |
| `format.js` | Định dạng tiền, số và phần trăm |

## Dữ liệu

| Endpoint | Dùng cho |
| --- | --- |
| `GET /admin/reports/summary` | Thẻ số liệu |
| `GET /admin/reports/revenue-by-day` | Biểu đồ doanh thu theo ngày |
| `GET /admin/reports/top-movies` | Top phim |
| `GET /admin/reports/by-cinema` | Bảng theo rạp, chỉ tải khi admin chưa chọn rạp |

Cách tính doanh thu và tỉ lệ lấp đầy: [README của API báo cáo](../../../../../services/api/src/modules/reports/README.md).

- Bộ lọc `range` và `cinemaId` nằm trên URL nên F5 hoặc gửi link vẫn giữ. Ngày tính theo giờ Việt Nam, gồm cả hôm nay.
- Manager không thấy ô chọn rạp và `cinemaId` trên URL bị bỏ qua. API vẫn tự kiểm tra phạm vi rạp.
- Khóa cache có ID tài khoản, nên đổi tài khoản trên cùng tab không thấy số liệu cũ.
- Mỗi phần tải riêng: một báo cáo lỗi thì các phần khác vẫn hiện, kèm nút **Thử lại**.

## Kiểm thử

```bash
npm test -w apps/web -- test/DashboardPage.test.jsx
npx playwright test e2e/dashboard.spec.js   # cần Docker Compose E2E đang chạy
```
