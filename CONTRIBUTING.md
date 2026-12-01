# Quy tắc làm việc

## Nhánh

- `main`: bản ổn định, dùng để nộp và deploy. Chỉ merge từ `develop`.
- `develop`: nhánh tích hợp hằng ngày. Đây là nhánh mặc định.
- `feature/<mã-task>-<mô-tả>`: mỗi task một nhánh, tách từ `develop`. Ví dụ `feature/A3-login-jwt`.
- `fix/<mô-tả>`: sửa lỗi.

Không push thẳng vào `main` hay `develop`: mọi thay đổi đi qua Pull Request.

## Commit (Conventional Commits)

```
<type>(<phạm vi>): <mô tả ngắn>

feat(auth): add refresh token rotation
fix(booking): prevent double seat hold
test(showtimes): add state machine tests
docs(readme): add demo accounts
```

`type`: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `ci`, `perf`.

Mỗi người tự commit code của mình bằng tài khoản GitHub của mình: điểm cá nhân tính theo lịch sử commit và PR.

## Pull Request

1. Tạo PR vào `develop`, ghi `Closes #<số issue>`.
2. Ít nhất 1 thành viên khác review và approve.
3. CI phải xanh.
4. Dùng "Squash and merge", rồi xóa nhánh.

## Quy ước code

- Code, tên bảng, cột, endpoint, trường JSON: tiếng Anh. Giao diện: tiếng Việt có dấu.
- Đổi API thì cập nhật OpenAPI trong cùng PR.
- Lỗi API theo một format chung: `{ "error": { "code": "...", "message": "..." } }`.
- Không commit `.env`; thêm biến mới vào `.env.example`.
