#!/usr/bin/env bash
# Tạo repo GitHub cho đồ án và cấu hình sẵn mọi thứ.
#
# Cách dùng (chạy ở thư mục gốc của project):
#   ./scripts/setup-github.sh <tên-repo> [user_TV2 user_TV3 user_TV4]
#
# Ví dụ:
#   ./scripts/setup-github.sh cinema-ticket-booking nguyenvana tranthib levanc
#
# Cần: git, GitHub CLI (gh) đã đăng nhập bằng `gh auth login`.
set -euo pipefail

REPO_NAME="${1:?Thiếu tên repo. Ví dụ: ./scripts/setup-github.sh cinema-ticket-booking}"
shift
MEMBERS=("$@")

command -v gh >/dev/null || { echo "Chưa cài GitHub CLI: https://cli.github.com"; exit 1; }
gh auth status >/dev/null || { echo "Hãy chạy: gh auth login"; exit 1; }

OWNER="$(gh api user --jq .login)"
REPO="$OWNER/$REPO_NAME"
echo "==> Tạo repo $REPO (private)"

# 1. Commit đầu tiên (dưới tên của bạn) và đẩy lên GitHub
if [ ! -d .git ]; then
  git init -b main
fi
git add -A
git commit -m "chore: initial project skeleton" || echo "(không có gì mới để commit)"
git branch -M main
gh repo create "$REPO" --private --source=. --remote=origin --push \
  --description "Cinema Ticket Booking System – React SPA + Node.js/Express (SOA)"

# 2. Nhánh develop làm nhánh mặc định
git checkout -B develop
git push -u origin develop
gh repo edit "$REPO" --default-branch develop \
  --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false \
  --delete-branch-on-merge --enable-wiki=false

# 3. Bảo vệ nhánh main và develop: bắt buộc PR, 1 review, CI xanh
protect() {
  local branch="$1"
  gh api -X PUT "repos/$REPO/branches/$branch/protection" \
    -H "Accept: application/vnd.github+json" --input - <<JSON >/dev/null
{
  "required_status_checks": { "strict": true, "contexts": ["test"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 1, "dismiss_stale_reviews": true },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
}
for b in main develop; do
  if protect "$b"; then
    echo "==> Đã bảo vệ nhánh $b"
  else
    echo "!! Không bật được bảo vệ nhánh $b. Repo private cần GitHub Pro (miễn phí với GitHub Student Developer Pack)"
    echo "   hoặc đổi repo sang public. Có thể bật lại sau: Settings → Branches."
  fi
done

# 4. Nhãn (label)
echo "==> Tạo label"
create_label() { gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force >/dev/null; }
create_label TV1 "1d76db" "TV1 – Xác thực, phân quyền, bảo mật"
create_label TV2 "0e8a16" "TV2 – Rạp, phim, suất chiếu"
create_label TV3 "d93f0b" "TV3 – Đặt vé, thanh toán, thông báo"
create_label TV4 "5319e7" "TV4 – Khung frontend, DevOps"
create_label backend  "c5def5" "Backend"
create_label frontend "bfdadc" "Frontend"
create_label security "b60205" "Bảo mật"
create_label test     "fbca04" "Kiểm thử"
create_label devops   "0052cc" "Docker, CI/CD, deploy"
create_label docs     "d4c5f9" "Báo cáo, tài liệu"
create_label common   "ededed" "Việc chung cả nhóm"

# 5. Milestone theo tuần
echo "==> Tạo milestone"
for w in 1 2 3 4 5; do
  gh api -X POST "repos/$REPO/milestones" -f title="Tuần $w" >/dev/null 2>&1 || true
done

# 6. Issue cho từng task trong scripts/tasks.tsv
echo "==> Tạo issue cho từng task"
while IFS=$'\t' read -r code member week area title; do
  [ -z "$code" ] && continue
  gh issue create --repo "$REPO" \
    --title "[$code] $title" \
    --body "Phụ trách: **$member** · Tuần $week

Xem tiêu chí hoàn thành trong tài liệu phân công. Mở PR vào \`develop\` với dòng \`Closes #<số issue>\`." \
    --label "$member" --label "$area" \
    --milestone "Tuần $week" >/dev/null
  echo "   $code"
done < scripts/tasks.tsv

# 7. Mời thành viên
for user in "${MEMBERS[@]}"; do
  gh api -X PUT "repos/$REPO/collaborators/$user" -f permission=push >/dev/null \
    && echo "==> Đã mời $user (họ cần chấp nhận lời mời qua email hoặc github.com/notifications)"
done

echo
echo "Xong: https://github.com/$REPO"
echo "Việc còn lại làm tay:"
echo "  - Mời giảng viên: Settings → Collaborators (quyền Read)"
echo "  - Gán người cho issue sau khi thành viên đã chấp nhận lời mời (lọc theo label TV1..TV4)"
