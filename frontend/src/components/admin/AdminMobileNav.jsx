import { NavLink } from 'react-router-dom';
import {
  ClipboardList,
  LayoutDashboard,
  MoreHorizontal,
  UserCog,
  Users,
} from 'lucide-react';

export default function AdminMobileNav({
  isMoreOpen = false,
  onOpenMore,
}) {
  const tabClass = (active) =>
    [
      'relative min-w-0 flex flex-col items-center justify-center gap-1 min-h-14 px-1 py-1.5 type-pill transition-[color] duration-150 cursor-pointer select-none',
      active ? 'text-shell-ink' : 'text-shell-muted hover:text-shell-ink',
    ].join(' ');

  return (
    <nav
      aria-label="Admin mobile navigation"
      className="lg:hidden shell-surface fixed bottom-0 inset-x-0 z-40 bg-shell text-shell-ink border-t border-shell-border pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-stretch max-w-2xl mx-auto">
        <NavLink
          to="/admin"
          end
          className={({ isActive }) => tabClass(isActive)}
        >
          {({ isActive }) => (
            <>
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
                />
              ) : null}
              <LayoutDashboard
                size={19}
                strokeWidth={1.85}
                className={isActive ? 'text-shell-indicator' : 'text-shell-muted'}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">Overview</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/admin/users"
          className={({ isActive }) => tabClass(isActive)}
        >
          {({ isActive }) => (
            <>
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
                />
              ) : null}
              <Users
                size={19}
                strokeWidth={1.85}
                className={isActive ? 'text-shell-indicator' : 'text-shell-muted'}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">Users</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/admin/audit-logs"
          className={({ isActive }) => tabClass(isActive)}
        >
          {({ isActive }) => (
            <>
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
                />
              ) : null}
              <ClipboardList
                size={19}
                strokeWidth={1.85}
                className={isActive ? 'text-shell-indicator' : 'text-shell-muted'}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">Logs</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/admin/profile"
          className={({ isActive }) => tabClass(isActive)}
        >
          {({ isActive }) => (
            <>
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
                />
              ) : null}
              <UserCog
                size={19}
                strokeWidth={1.85}
                className={isActive ? 'text-shell-indicator' : 'text-shell-muted'}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">Profile</span>
            </>
          )}
        </NavLink>

        <button
          type="button"
          onClick={onOpenMore}
          aria-expanded={isMoreOpen}
          aria-controls="admin-mobile-drawer"
          className={tabClass(isMoreOpen)}
        >
          <MoreHorizontal
            size={19}
            strokeWidth={1.85}
            className={isMoreOpen ? 'text-shell-indicator' : 'text-shell-muted'}
            aria-hidden="true"
          />
          <span className="truncate max-w-full">More</span>
        </button>
      </div>
    </nav>
  );
}
