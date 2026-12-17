import { NavLink } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import Tooltip from '../ui/Tooltip';
import BrandMark from '../layout/BrandMark';

const ADMIN_NAV_ITEMS = [
  {
    label: 'Overview',
    to: '/admin',
    end: true,
    icon: LayoutDashboard,
  },
  {
    label: 'User Management',
    to: '/admin/users',
    end: false,
    icon: Users,
  },
  {
    label: 'Audit Logs',
    to: '/admin/audit-logs',
    end: false,
    icon: ClipboardList,
  },
  {
    label: 'Profile & Theme',
    to: '/admin/profile',
    end: false,
    icon: UserCog,
  },
];

export default function AdminSidebar({
  user = null,
  onNavigate,
  onLogout,
  onCloseMobile = null,
}) {
  const { isDark, toggleTheme } = useTheme();

  const displayName = user?.name || 'Administrator';
  const displayEmail = user?.email || 'admin@voicenote.local';

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const linkClass = (active) =>
    [
      'relative flex items-center gap-2.5 rounded-xl px-3 py-2 type-nav-item transition-[color,background-color] duration-150 ease-in-out min-h-10',
      active
        ? 'bg-shell-active text-shell-ink'
        : 'text-shell-muted hover:bg-shell-hover hover:text-shell-ink',
    ].join(' ');

  return (
    <aside
      aria-label="Admin sidebar"
      className={[
        'shell-surface flex flex-col h-full text-shell-ink',
        onCloseMobile
          ? 'w-[248px] bg-shell bg-[image:var(--gradient-shell)] border-r border-shell-border'
          : 'w-[228px] lg:bg-transparent',
      ].join(' ')}
    >
      {/* Brand header */}
      <div className="h-16 flex items-center justify-between px-3.5 border-b border-shell-border shrink-0 gap-2">
        <NavLink
          to="/admin"
          onClick={onNavigate}
          aria-label="VoiceNote Admin home"
          className="rounded-lg inline-flex items-center min-w-0"
        >
          <BrandMark showLabel tone="shell" />
        </NavLink>

        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="w-9 h-9 -mr-1 rounded-xl flex items-center justify-center text-shell-muted hover:text-shell-ink hover:bg-shell-hover transition-[color,background-color] duration-150 cursor-pointer shrink-0"
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Role banner */}
      <div className="px-3.5 pt-4 pb-1">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-shell-border bg-shell-card px-2.5 py-1 type-pill text-shell-indicator">
          <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
          <span>Admin Console</span>
        </div>
      </div>

      {/* Navigation sections */}
      <nav
        aria-label="Admin navigation"
        className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5"
      >
        <div>
          <p className="px-3 mb-2 type-eyebrow text-shell-muted">
            Administration
          </p>
          <ul className="space-y-1">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) => linkClass(isActive)}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <span
                            aria-hidden="true"
                            className="absolute top-2 bottom-2 left-1 w-[3px] bg-shell-indicator rounded-full"
                          />
                        ) : null}
                        <Icon
                          size={17}
                          strokeWidth={1.75}
                          className={[
                            'shrink-0',
                            isActive ? 'text-shell-indicator' : 'text-shell-muted',
                          ].join(' ')}
                          aria-hidden="true"
                        />
                        <span className="flex-1 truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* Bottom workspace switch, theme toggle & admin profile footer */}
      <div className="border-t border-shell-border p-2.5 space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <NavLink
              to="/"
              end
              onClick={onNavigate}
              className={({ isActive }) => linkClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  <ArrowLeft
                    size={16}
                    strokeWidth={1.75}
                    className={[
                      'shrink-0',
                      isActive ? 'text-shell-indicator' : 'text-shell-muted',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <span className="truncate">My Workspace</span>
                </>
              )}
            </NavLink>
          </div>

          <Tooltip
            content={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            side="top"
          >
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-shell-muted hover:text-shell-ink hover:bg-shell-hover border border-shell-border/80 bg-shell-card/60 transition-[color,background-color] duration-150 cursor-pointer shrink-0"
            >
              {isDark ? (
                <Sun size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </Tooltip>
        </div>

        <div className="rounded-xl bg-shell-card border border-shell-border flex items-center gap-2 px-2.5 py-2">
          <div className="w-8 h-8 rounded-full bg-shell-active text-shell-indicator border border-shell-border type-label flex items-center justify-center shrink-0">
            {initials || 'AD'}
          </div>

          <div className="flex-1 min-w-0">
            <p className="type-label text-shell-ink truncate">
              {displayName}
            </p>
            <p className="type-caption text-shell-muted truncate">
              {displayEmail}
            </p>
          </div>

          {onLogout ? (
            <Tooltip content="Log out" side="top">
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                className="p-1.5 rounded-lg text-shell-muted hover:text-shell-ink hover:bg-shell-hover transition-[color,background-color] duration-150 cursor-pointer shrink-0"
              >
                <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
