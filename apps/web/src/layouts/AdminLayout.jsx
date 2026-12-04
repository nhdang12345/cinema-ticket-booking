import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { SkipLink } from '@/components/SkipLink.jsx';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { cn } from '@/lib/utils';

// Menu quản trị lọc theo vai trò. Thêm mục mới vào đây khi có trang mới.
// Lưu ý: ẩn menu chỉ là UX; quyền thật sự phải được kiểm tra ở backend và route guard (TV1).
export const ADMIN_NAV = [
  { to: '/admin', label: 'Tổng quan', roles: ['admin', 'manager'], end: true },
  { to: '/admin/cinemas', label: 'Cụm rạp & phòng chiếu', roles: ['admin', 'manager'] },
  { to: '/admin/movies', label: 'Phim', roles: ['admin'] },
  { to: '/admin/showtimes', label: 'Suất chiếu', roles: ['admin', 'manager'] },
  { to: '/admin/pricing', label: 'Bảng giá & combo', roles: ['admin'] },
  { to: '/admin/users', label: 'Người dùng', roles: ['admin'] },
  { to: '/admin/check-in', label: 'Soát vé', roles: ['staff', 'manager'] },
];

function navClass({ isActive }) {
  return cn(
    'block rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent',
    isActive && 'bg-primary text-primary-foreground hover:bg-primary',
  );
}

export default function AdminLayout() {
  const { user, clearSession } = useAuth();
  const [open, setOpen] = useState(false);
  const items = ADMIN_NAV.filter((item) => user && item.roles.includes(user.role));

  const nav = (onNavigate) => (
    <nav aria-label="Menu quản trị" className="space-y-1">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={navClass} onClick={onNavigate}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-muted/40 text-foreground">
      <SkipLink />

      <aside className="hidden w-64 shrink-0 border-r bg-background p-4 md:block">
        <Link to="/" className="mb-6 block text-lg font-bold">
          Cinema · Quản trị
        </Link>
        {nav()}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-3 border-b bg-background px-4">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Mở menu quản trị">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>Quản trị</SheetTitle>
              </SheetHeader>
              <div className="px-4">{nav(() => setOpen(false))}</div>
            </SheetContent>
          </Sheet>

          <div className="ml-auto flex items-center gap-3 text-sm">
            {user && (
              <span>
                {user.fullName} <span className="text-muted-foreground">({user.role})</span>
              </span>
            )}
            <Button variant="outline" size="sm" onClick={clearSession}>
              Đăng xuất
            </Button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}