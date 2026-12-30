# Báo cáo · E4 · TV4

Thống kê cho dashboard quản trị (E5). Chỉ đọc dữ liệu, không ghi.

| Method | Path | Kết quả trong `data` |
| --- | --- | --- |
| GET | `/admin/reports/summary` | `revenue, ticketsSold, bookings, comboRevenue, occupancyRate` |
| GET | `/admin/reports/revenue-by-day` | Mỗi ngày một dòng: `date, revenue, ticketsSold` |
| GET | `/admin/reports/top-movies` | `movieId, title, revenue, ticketsSold, occupancyRate`, thêm `limit` (mặc định 5) |
| GET | `/admin/reports/by-cinema` | `cinemaId, name, revenue, ticketsSold, occupancyRate`, thêm `limit` (mặc định 10) |

Query chung: `from`, `to` (bắt buộc, `YYYY-MM-DD`, tính cả hai đầu, tối đa 366 ngày) và `cinemaId` (tùy chọn).

## Cách tính

- **Doanh thu, số vé, số đơn:** đơn `confirmed`, tính theo ngày xác nhận (`confirmed_at`) giờ Việt Nam. Doanh thu gồm vé và combo, lấy từ giá đã chốt trong đơn. Đơn đã hủy không được tính, kể cả khi đang chờ hoàn tiền.
- **Tỉ lệ lấp đầy:** ghế đã bán / tổng ghế của các suất đã mở bán có **giờ chiếu** trong khoảng. Vé mua trước khoảng này cho suất trong khoảng vẫn được tính. Suất `draft` không được tính. Ghế đôi tính là một ghế, một vé.
- Vì hai nhóm số liệu dùng hai mốc thời gian khác nhau, một phim có thể có doanh thu trong khoảng mà tỉ lệ lấp đầy bằng 0 (vé bán trước cho suất ở tương lai).

## Phân quyền

Admin xem mọi rạp. Manager chỉ xem rạp được gán: không gửi `cinemaId` thì tự lấy rạp của mình, gửi rạp khác trả 404. Staff và customer nhận 403.

## Dữ liệu và kiểm thử

Đọc `bookings`, `booking_seats`, `showtimes`, `rooms`, `seats`, `movies`, `cinemas`. Migration `20261227000100` thêm index `bookings_confirmed_at_idx`.

```bash
npm test -w services/api                  # quyền và kiểm tra query
npm run test:db -w services/api           # số liệu trên PostgreSQL
```
