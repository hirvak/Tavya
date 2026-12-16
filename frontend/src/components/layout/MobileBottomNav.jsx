import { NavLink, useLocation } from 'react-router-dom';
import {
  AudioLines,
  FileText,
  Home,
  Mic,
  MoreHorizontal,
} from 'lucide-react';

export default function MobileBottomNav({
  isMoreOpen = false,
  onOpenMore,
}) {
  const location = useLocation();
  const isFavourites =
    location.pathname === '/notes' &&
    new URLSearchParams(location.search).get('favourite') === 'true';
  const isNotesActive =
    (location.pathname === '/notes' || location.pathname.startsWith('/notes/')) &&
    !isFavourites;
  const isLibraryActive =
    location.pathname === '/library' ||
    location.pathname.startsWith('/recordings/');

  const tabClass = (active) =>
    [
      'relative min-w-0 flex flex-col items-center justify-center gap-1 min-h-14 px-1 py-1.5 type-pill transition-[color] duration-150 cursor-pointer select-none',
      active ? 'text-shell-ink' : 'text-shell-muted hover:text-shell-ink',
    ].join(' ');

  return (
    <nav
      aria-label="Mobile primary navigation"
      className="lg:hidden shell-surface fixed bottom-0 inset-x-0 z-40 bg-shell text-shell-ink border-t border-shell-border pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-stretch max-w-2xl mx-auto">
        <NavLink
          to="/"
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
              <Home
                size={19}
                strokeWidth={1.85}
                className={isActive ? 'text-shell-indicator' : 'text-shell-muted'}
                aria-hidden="true"
              />
              <span className="truncate max-w-full">Dashboard</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/library"
          className={() => tabClass(isLibraryActive)}
        >
          <>
            {isLibraryActive ? (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
              />
            ) : null}
            <AudioLines
              size={19}
              strokeWidth={1.85}
              className={isLibraryActive ? 'text-shell-indicator' : 'text-shell-muted'}
              aria-hidden="true"
            />
            <span className="truncate max-w-full">Library</span>
          </>
        </NavLink>

        <NavLink
          to="/record"
          className={({ isActive }) => tabClass(isActive)}
        >
          {({ isActive }) => (
            <>
              <span
                className={[
                  'w-9 h-7 rounded-full flex items-center justify-center transition-[transform,opacity] duration-150',
                  'bg-record text-on-record border border-mint/45 shadow-xs',
                  isActive ? 'ring-2 ring-shell-indicator/75 ring-offset-1 ring-offset-shell' : '',
                ].join(' ')}
              >
                <Mic size={16} strokeWidth={2.1} aria-hidden="true" />
              </span>
              <span className={isActive ? 'text-shell-ink font-semibold' : ''}>
                Record
              </span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/notes"
          className={() => tabClass(isNotesActive)}
        >
          <>
            {isNotesActive ? (
              <span
                aria-hidden="true"
                className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
              />
            ) : null}
            <FileText
              size={19}
              strokeWidth={1.85}
              className={isNotesActive ? 'text-shell-indicator' : 'text-shell-muted'}
              aria-hidden="true"
            />
            <span className="truncate max-w-full">Notes</span>
          </>
        </NavLink>

        <button
          type="button"
          onClick={onOpenMore}
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
          aria-controls="mobile-nav-drawer"
          className={tabClass(isMoreOpen)}
        >
          {isMoreOpen ? (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2.5px] bg-shell-indicator rounded-b-full"
            />
          ) : null}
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
