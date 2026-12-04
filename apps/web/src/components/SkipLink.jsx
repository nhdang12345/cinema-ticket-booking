// Link "bỏ qua menu" cho người dùng bàn phím/trình đọc màn hình (WCAG 2.4.1).
// Chỉ hiện ra khi được focus bằng phím Tab.
export function SkipLink() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
    >
      Bỏ qua tới nội dung chính
    </a>
  );
}