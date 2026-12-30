# Tra cứu, lịch sử và soát vé · D9

| Route | Trang | Ai dùng |
| --- | --- | --- |
| `/tickets/lookup` | [`TicketLookupPage`](../../pages/tickets/TicketLookupPage.jsx) | Mọi người, bằng mã đặt chỗ và email |
| `/me/bookings` | [`MyBookingsPage`](../../pages/tickets/MyBookingsPage.jsx) | Khách hàng đã đăng nhập |
| `/me/bookings/:bookingId` | [`MyBookingDetailPage`](../../pages/tickets/MyBookingDetailPage.jsx) | Chủ đơn: xem, thanh toán tiếp, hủy |
| `/admin/check-in` | [`CheckInPage`](../../pages/admin/CheckInPage.jsx) | Nhân viên, quản lý, admin |

## Các file

| File | Việc |
| --- | --- |
| `api.js` | Các hàm gọi API của bốn trang trên |
| `BookingDetails.jsx` | Chi tiết đơn, dùng chung cho tra cứu và lịch sử |
| `CancelBookingButton.jsx` | Nút hủy có hộp thoại xác nhận |
| `CheckInForm.jsx`, `CameraScanner.jsx` | Nhập, quét mã QR và hiện kết quả soát vé |
| `AttendeeList.jsx` | Danh sách khách của suất, lọc theo trạng thái vé |
| `CustomerOnly.jsx` | Chờ khôi phục phiên rồi mới báo cần đăng nhập |
| `labels.js`, `StatusBadge.jsx` | Tên tiếng Việt và màu của từng trạng thái |

## Tra cứu và hủy

- Mã đặt chỗ và email chỉ đi trong body của request: không lên URL, không lưu vào trình duyệt.
- Kết quả tra cứu chỉ hiện email đã che, không có họ tên và số điện thoại.
- Nút hủy hiện theo trường `canCancel` do API trả về, giao diện không tự tính hạn hủy.
- Cache lịch sử có ID tài khoản trong query key, để người đăng nhập sau không thấy đơn của người trước.

## Soát vé

1. Chọn suất chiếu. Suất xuất hiện trong danh sách từ 60 phút trước giờ chiếu đến khi chiếu xong.
2. Nhập mã, dùng máy quét, hoặc quét bằng camera.
3. Màn hình báo một trong các kết quả: thành công, vé đã soát trước đó, vé không hợp lệ, không tìm thấy vé, hoặc chưa soát được (lỗi mạng, máy chủ).

Mã QR là bí mật của vé nên được gửi đi rồi xóa ngay khỏi ô nhập, không đưa vào state, cache hay log.

**Camera** cần `BarcodeDetector` của trình duyệt. Trình duyệt không hỗ trợ, ví dụ Firefox, sẽ không hiện nút **Quét bằng camera**; khi đó dùng ô nhập mã hoặc máy quét.

API và mã lỗi: [README của bookings](../../../../../services/api/src/modules/bookings/README.md)

## Kiểm tra

```powershell
npm.cmd test -w apps/web -- TicketLookupPage MyBookingsPage CheckInPage
```

E2E: [luồng 3](../../../../../e2e/flow3-customer-booking.spec.js) (lịch sử, hủy vé), [luồng 4](../../../../../e2e/flow4-guest-booking.spec.js) và [luồng 5](../../../../../e2e/flow5-showtime-ops.spec.js) (soát vé).
