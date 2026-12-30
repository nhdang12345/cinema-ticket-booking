import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Menu, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { SkipLink } from '@/components/SkipLink.jsx';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import MoviePhaseNav from '@/features/catalog/MoviePhaseNav.jsx';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/showtimes', label: 'Lịch chiếu' },
  { to: '/tickets/lookup', label: 'Tra cứu vé' },
];

const DASHBOARD_ROLES = ['admin', 'manager'];

function navClass({ isActive }) {
  return cn(
    'inline-flex min-h-10 items-center rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring',
    isActive && 'bg-accent text-accent-foreground',
  );
}

export default function CustomerLayout() {
  const { user, isAuthenticated, logout } = useAuth();
  const [open, setOpen] = useState(false);

  const links = (onNavigate) =>
    NAV_ITEMS.map((item) => (
      <NavLink key={item.to} to={item.to} className={navClass} onClick={onNavigate}>
        {item.label}
      </NavLink>
    ));

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SkipLink />
      <header className="sticky top-0 z-40 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-5 sm:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="size-10 lg:hidden" aria-label="Mở menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <nav aria-label="Menu chính" className="flex flex-col gap-1 px-4">
                {links(() => setOpen(false))}
                {isAuthenticated && (
                  <NavLink to="/profile" className={navClass} onClick={() => setOpen(false)}>
                    Hồ sơ
                  </NavLink>
                )}
              </nav>
            </SheetContent>
          </Sheet>

          <Link to="/" className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-ring">
            <Ticket aria-hidden="true" className="size-5 text-primary" />
            Cinema
          </Link>

          <nav aria-label="Menu chính" className="hidden items-center gap-2 lg:flex">
            <MoviePhaseNav />
            {links()}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            {isAuthenticated ? (
              <>
                {DASHBOARD_ROLES.includes(user.role) && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/admin">Quản trị</Link>
                  </Button>
                )}
                {user.role === 'staff' && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/admin/check-in">Soát vé</Link>
                  </Button>
                )}
                {user.role === 'customer' && (
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/me/bookings">Vé của tôi</Link>
                  </Button>
                )}
                <Link to="/profile" className="hidden max-w-40 truncate text-sm hover:underline xl:inline">
                  {user.fullName}
                </Link>
                <Button variant="ghost" size="sm" onClick={logout}>
                  Đăng xuất
                </Button>
              </>
            ) : (
              <Button asChild className="h-10 px-4">
                <Link to="/login">Đăng nhập</Link>
              </Button>
            )}
          </div>
        </div>
        <nav aria-label="Phim" className="mx-auto max-w-6xl px-4 pb-3 sm:px-6 lg:hidden">
          <MoviePhaseNav />
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-9">
        <Outlet />
      </main>

      <footer className="border-t bg-card py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Cinema
      </footer>
    </div>
  );
}
