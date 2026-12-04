import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { SkipLink } from '@/components/SkipLink.jsx';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/movies', label: 'Phim' },
  { to: '/showtimes', label: 'Lịch chiếu' },
  { to: '/tickets/lookup', label: 'Tra cứu vé' },
];

const STAFF_ROLES = ['staff', 'manager', 'admin'];

function navClass({ isActive }) {
  return cn(
    'rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent',
    isActive && 'bg-accent text-accent-foreground',
  );
}

export default function CustomerLayout() {
  const { user, isAuthenticated, clearSession } = useAuth();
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
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Mở menu">
                <Menu aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>Menu</SheetTitle>
              </SheetHeader>
              <nav aria-label="Menu chính" className="flex flex-col gap-1 px-4">
                {links(() => setOpen(false))}
              </nav>
            </SheetContent>
          </Sheet>

          <Link to="/" className="text-lg font-bold">
            Cinema
          </Link>

          <nav aria-label="Menu chính" className="hidden gap-1 md:flex">
            {links()}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {isAuthenticated ? (
              <>
                {STAFF_ROLES.includes(user.role) && (
                  <Button asChild variant="outline" size="sm">
                    <Link to="/admin">Quản trị</Link>
                  </Button>
                )}
                <span className="hidden text-sm sm:inline">{user.fullName}</span>
                <Button variant="ghost" size="sm" onClick={clearSession}>
                  Đăng xuất
                </Button>
              </>
            ) : (
              <Button asChild size="sm">
                <Link to="/login">Đăng nhập</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Cinema Ticket Booking System
      </footer>
    </div>
  );
}