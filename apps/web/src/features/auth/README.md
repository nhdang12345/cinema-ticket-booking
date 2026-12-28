# Frontend Auth

`AuthProvider` trong `AuthContext.jsx` quản lý phiên. Access token nằm trong bộ nhớ, còn cookie refresh do API đặt với `HttpOnly`. Khi tải lại trang, provider gọi refresh để khôi phục phiên.

- `authRequest.js` là client cho endpoint Auth. `AuthContext.jsx` gọi refresh một lần khi request hồ sơ, đổi mật khẩu hoặc đăng xuất mọi phiên gặp `401`. Các request qua `lib/api.js` dùng cùng hàm refresh do provider đăng ký.
- `RequireAuth.jsx` bảo vệ route trong `router.jsx`. Người chưa đăng nhập về `/login`. Route có danh sách vai trò sẽ kiểm tra quyền trước khi render.
- `verification.js` và `ResendVerificationForm.jsx` xử lý xác thực email và gửi lại link. Các trang xác thực và đặt lại mật khẩu đọc `#token=...` rồi xóa fragment khỏi URL.
- `ProfileBookingHistory.jsx` hiển thị tối đa ba đơn gần nhất của khách hàng và liên kết tới `/me/bookings`. Query key gồm ID người dùng để tách cache theo tài khoản.

Trang đăng nhập, đăng ký, hồ sơ, đổi mật khẩu và khôi phục mật khẩu nằm trong [`pages/auth`](../../pages/auth). Xem quy ước về JWT, cookie và giới hạn thu hồi trong [hợp đồng Auth](../../../../../docs/auth-contract.md).

Test liên quan có trong [`test/AuthSession.test.jsx`](../../../test/AuthSession.test.jsx), [`test/PasswordReset.test.jsx`](../../../test/PasswordReset.test.jsx) và [`test/ProfileBookingHistory.test.jsx`](../../../test/ProfileBookingHistory.test.jsx).
