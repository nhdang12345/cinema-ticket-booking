# Đặt vé · D8

Luồng chọn ghế, combo, thông tin nhận vé và thanh toán. Dùng được cho khách vãng lai và tài khoản khách hàng.

| Route | Trang | Việc |
| --- | --- | --- |
| `/booking/:showtimeId` | [`BookingPage`](../../pages/booking/BookingPage.jsx) | Bốn bước đặt vé |
| `/booking/payment-result?bookingId=...` | [`PaymentResultPage`](../../pages/booking/PaymentResultPage.jsx) | Kết quả sau khi thanh toán |

## Bốn bước

```text
 seats ──giữ ghế──► details ──► review ──tạo đơn──► booked ──► trang thanh toán ──► trang kết quả
   ▲                   ▲           │
   │                   └───sửa─────┘
   └──────── nhả ghế hoặc hết hạn (từ details, review)
```

`reducer.js` giữ toàn bộ trạng thái của luồng theo mẫu Flux: thành phần giao diện gửi action, reducer thuần trả state mới, giao diện vẽ lại theo state. Reducer không gọi API.

| Loại state | Nơi lưu |
| --- | --- |
| Bước đang ở, ghế đã chọn, combo, thông tin khách, đơn | `useReducer` trong `BookingPage` |
| Suất chiếu, sơ đồ ghế, tình trạng ghế, combo, kết quả đơn | TanStack Query (`hooks.js`) |
| ID suất, ID đơn | URL |
| Lượt giữ và đơn của tab | `sessionStorage` (`session.js`), để tải lại trang không mất |

## Các file

| File | Việc |
| --- | --- |
| `SeatStep`, `SeatMap` | Sơ đồ ghế, chú thích, tạm tính. Đi giữa các ghế bằng phím mũi tên, Home, End |
| `DetailsStep` | Combo và form thông tin (react-hook-form + zod) |
| `ReviewStep`, `BookedStep` | Xem lại đơn, mã đặt vé và nút thanh toán |
| `HoldCountdown` | Đếm ngược theo giờ máy chủ, không phụ thuộc đồng hồ của khách |
| `seats.js` | Tính tiền ghế, cảnh báo sớm ghế trống lẻ. Máy chủ mới là nơi quyết định |
| `messages.js` | Đổi mã lỗi của API thành câu dễ hiểu |
| `redirect.js` | Chuyển sang trang thanh toán, chỉ nhận địa chỉ `http` hoặc `https` |

## Quy tắc cần giữ

- **Tình trạng ghế** được tải lại mỗi 5 giây khi đang chọn. Ghế vừa bị người khác giữ sẽ tự bỏ chọn kèm thông báo.
- **Mất mạng khi giữ ghế hoặc tạo đơn:** nút **Thử lại** gửi đúng `Idempotency-Key` cũ, nên không tạo hai lượt giữ hay hai đơn.
- **Trang kết quả hỏi Core**, không tin vào việc được chuyển hướng về. Trang hỏi lại tối đa 8 lần trong khoảng một phút, giãn dần để không vượt giới hạn tra cứu.
- **Token giữ ghế** chỉ nằm trong `sessionStorage` của tab và bị xóa khi đơn đã có kết quả. Dữ liệu của một tài khoản không hiện cho tài khoản khác dùng chung tab.
- Tối đa 8 ghế mỗi lần (ghế đôi tính là một) và 10 phần mỗi combo.

API và mã lỗi: [giữ ghế](../../../../../services/api/src/modules/holds/README.md) · [đặt vé](../../../../../services/api/src/modules/bookings/README.md)

## Kiểm tra

```powershell
npm.cmd test -w apps/web -- booking-reducer SeatMap BookingPage PaymentResultPage
```

E2E: [luồng 3](../../../../../e2e/flow3-customer-booking.spec.js) và [luồng 4](../../../../../e2e/flow4-guest-booking.spec.js).
