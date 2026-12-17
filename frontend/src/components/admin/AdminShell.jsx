import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import AdminMobileNav from './AdminMobileNav';
import AdminSidebar from './AdminSidebar';

function getAdminSectionLabel(pathname) {
  if (pathname.startsWith('/admin/users')) return 'User Management';
  if (pathname.startsWith('/admin/audit-logs')) return 'Audit Logs';
  if (pathname.startsWith('/admin/profile')) return 'Profile & Theme';
  return 'Overview';
}

function AdminMobileDrawer({ isOpen, onClose, user, onLogout }) {
  const previousFocusRef = useRef(null);
  const drawerPanelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      const firstFocusable = drawerPanelRef.current?.querySelector('button, a');
      firstFocusable?.focus?.();
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key === 'Tab' && drawerPanelRef.current) {
        const focusable = Array.from(
          drawerPanelRef.current.querySelectorAll(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);

      if (
        previousFocusRef.current instanceof HTMLElement &&
        previousFocusRef.current.isConnected
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      id="admin-mobile-drawer"
      className="fixed inset-0 z-50 lg:hidden flex bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Admin navigation menu"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerPanelRef}
        className="relative h-full flex animate-studio-slide shadow-[var(--shadow-overlay)]"
      >
        <AdminSidebar
          user={user}
          onNavigate={onClose}
          onLogout={onLogout}
          onCloseMobile={onClose}
        />
      </div>
    </div>
  );
}

export default function AdminShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const sectionLabel = getAdminSectionLabel(location.pathname);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-paper lg:bg-shell lg:bg-[image:var(--gradient-shell)] text-ink lg:p-3 lg:gap-3">
      {/* Desktop fixed-width admin sidebar */}
      <div className="hidden lg:block shrink-0 z-20">
        <div className="sticky top-3 h-[calc(100vh-1.5rem)]">
          <AdminSidebar user={user} onLogout={handleLogout} />
        </div>
      </div>

      {/* Mobile slide-in drawer */}
      <AdminMobileDrawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
      />

      {/* Inset admin content panel */}
      <div className="flex-1 flex flex-col min-w-0 bg-paper bg-[image:var(--gradient-canvas)] lg:rounded-[24px] lg:border lg:border-shell-border/50 overflow-x-clip lg:shadow-[var(--shadow-overlay)]">
        <header className="sticky top-0 z-30 h-16 bg-paper/72 backdrop-blur-md border-b border-border lg:rounded-t-[24px] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Badge variant="accent">
              <ShieldCheck size={12} strokeWidth={2} aria-hidden="true" />
              <span>Admin</span>
            </Badge>
            <span className="text-border hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="type-label text-ink truncate">{sectionLabel}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex flex-col items-end min-w-0">
              <span className="type-label text-ink truncate max-w-[180px]">
                {user?.name || 'Administrator'}
              </span>
              <span className="type-caption text-ink-muted truncate max-w-[200px]">
                {user?.email || ''}
              </span>
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={LogOut}
              onClick={handleLogout}
            >
              Log out
            </Button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:p-8 py-6 pb-24 lg:pb-8">
          {children || <Outlet />}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <AdminMobileNav
        isMoreOpen={mobileMenuOpen}
        onOpenMore={() => setMobileMenuOpen(true)}
      />
    </div>
  );
}
