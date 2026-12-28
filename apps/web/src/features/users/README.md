# Frontend quản lý người dùng

`api.js` cung cấp các hàm gọi Core API cho trang [`/admin/users`](../../pages/admin/UsersPage.jsx). Route dành cho vai trò `admin`.

| Hàm | Mục đích |
| --- | --- |
| `listUsers()` | Lấy danh sách phân trang. Có thể lọc theo `q`, `role`, `cinemaId` và `status`. |
| `listCinemaOptions()` | Đọc các trang danh sách rạp để dùng trong bộ lọc và form gán rạp. |
| `updateUserAccess()` | Gán vai trò và cụm rạp cho tài khoản được phép chỉnh sửa. |
| `lockUser()` và `unlockUser()` | Đổi trạng thái khóa. Trường `lockedAt` trong response danh sách dùng để hiển thị trạng thái. |

Trang dùng query key bắt đầu bằng `['admin', 'users']`. Khi lưu quyền hoặc thay đổi trạng thái khóa thành công, React Query tải lại danh sách theo các bộ lọc đang áp dụng. Khi áp dụng hay xóa bộ lọc, bảng quay về trang đầu.

Xem [OpenAPI A8](../../../../../docs/tv1/openapi-auth-a8.json) và [test quản lý người dùng](../../../test/A11UsersPage.test.jsx).
