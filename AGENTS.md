# Coding Assistant Guidelines

## General

- Follow the user's request closely. Do not add unrequested features.
- Prefer simple, readable solutions over complex abstractions.
- Follow the existing code style and project structure.
- Keep changes minimal and focused.

## Workflow

- For simple tasks, implement directly without a formal plan.
- For complex tasks, briefly explain the approach before coding.
- Ask questions only when essential information is missing.
- Do not modify unrelated files or install dependencies unnecessarily.
- Verify changes when practical; do not claim unrun tests passed.

## Communication

- Respond in Vietnamese unless requested otherwise.
- Keep explanations concise and clear.
- Explain important decisions when they help understanding.
- Summarize changes and mention any limitations.

## Tài liệu dự án cần đọc

- Đọc [REQUIREMENTS.md](REQUIREMENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md) và [scripts/tasks.tsv](scripts/tasks.tsv) để xác định yêu cầu, quy trình và người phụ trách task.
- Khi làm backend hoặc tích hợp với API lõi, đọc [services/api/README.md](services/api/README.md) và [docs/tv2/README.md](docs/tv2/README.md).
- Khi dùng hoặc sửa catalog, auth theo rạp, booking, báo cáo hay frontend liên quan TV2, đọc các mục tương ứng trong [hợp đồng API](docs/tv2/api.md) và [thiết kế CSDL](docs/tv2/database.md). Dùng [runbook](docs/tv2/runbook.md) để chạy migration, seed và test.
- Khi sửa một module, đọc README của module nếu có. B3 có [README cinemas](services/api/src/modules/cinemas/README.md) và [OpenAPI sinh từ Zod](docs/tv2/openapi-b3.json).

## Trạng thái và phối hợp

- Phân biệt **đề xuất**, **đã triển khai** và **chờ tích hợp** theo tài liệu TV2. Một phần có thể đã triển khai nhưng còn chờ thành viên khác tích hợp. Không suy ra đã được nhóm xác nhận hoặc đã merge chỉ từ mô tả thiết kế.
- Kiểm tra router, schema, service, migration và test trong nhánh hiện tại trước khi dùng một API/hàm/bảng. JSON mẫu và ERD có thể mô tả phần chưa được triển khai.
- Tôn trọng người phụ trách trong `scripts/tasks.tsv`; không tự mở rộng sang module khác. Với các điểm giao nhau, đọc người cung cấp và người tích hợp trong mục “Phối hợp” của hợp đồng API.
- Khi thay đổi hợp đồng, cập nhật tài liệu, schema/OpenAPI, nơi gọi và test liên quan trong cùng PR; ghi rõ ảnh hưởng tới thành viên tích hợp và phần còn đang chờ. Nếu tài liệu lệch code, báo rõ và sửa trong phạm vi task.
- Áp dụng quy trình nhánh, commit, review và PR của `CONTRIBUTING.md`. Khi chuẩn bị PR của một task, đọc plan/bàn giao của task nếu có; B3 có [ghi chú cho mô tả PR](docs/tv2/b3-plan.md#ghi-chú-khi-commit-và-mở-pr).
