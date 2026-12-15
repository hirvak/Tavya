import { NavLink, useLocation } from 'react-router-dom';
import {
  AudioLines,
  FileText,
  Home,
  LogOut,
  Mic,
  Moon,
  Settings,
  Sparkles,
  Star,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import BrandMark from './BrandMark';

export default function Sidebar({
  user = null,
  onNavigate,
  onLogout,
  onCloseMobile = null,
}) {
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const isFavouritesActive =
    location.pathname === '/notes' &&
    new URLSearchParams(location.search).get('favourite') === 'true';
  const isNotesActive =
    (location.pathname === '/notes' || location.pathname.startsWith('/notes/')) &&
    !isFavouritesActive;
  const isLibraryActive =
    location.pathname === '/library' ||
    location.pathname.startsWith('/recordings/');

  const displayName = user?.name || 'Your Name';
  const displayEmail = user?.email || 'you@example.com';

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const linkClass = (active) =>
    [
      'relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-[color,background-color] duration-150 ease-in-out',
      active
        ? 'bg-accent-soft text-accent-hover font-medium'
        : 'text-ink-secondary hover:bg-elevated hover:text-ink',
    ].join(' ');

  return (
    <aside className="flex flex-col h-full w-[252px] bg-sunken border-r border-border">
      {/* Brand header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-border shrink-0">
        <NavLink to="/" onClick={onNavigate} className="rounded-lg">
          <BrandMark />
        </NavLink>
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="p-1.5 -mr-1.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-elevated transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
          >
            <X size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Navigation sections */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Workspace
          </p>
          <ul className="space-y-1">
            <li>
              <NavLink
                to="/"
                end
                onClick={onNavigate}
                className={({ isActive }) => linkClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                      />
                    ) : null}
                    <Home
                      size={18}
                      strokeWidth={1.75}
                      className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate">Dashboard</span>
                  </>
                )}
              </NavLink>
            </li>

            <li>
              <NavLink
                to="/notes"
                onClick={onNavigate}
                className={() => linkClass(isNotesActive)}
              >
                <>
                  {isNotesActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                    />
                  ) : null}
                  <FileText
                    size={18}
                    strokeWidth={1.75}
                    className={`shrink-0 ${isNotesActive ? 'text-accent' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">My Notes</span>
                </>
              </NavLink>
            </li>

            <li>
              <NavLink
                to="/notes?favourite=true"
                onClick={onNavigate}
                className={() => linkClass(isFavouritesActive)}
              >
                <>
                  {isFavouritesActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                    />
                  ) : null}
                  <Star
                    size={18}
                    strokeWidth={1.75}
                    className={`shrink-0 ${isFavouritesActive ? 'text-accent' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">Favourites</span>
                </>
              </NavLink>
            </li>

            <li>
              <NavLink
                to="/ai-workspace"
                onClick={onNavigate}
                className={({ isActive }) => linkClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                      />
                    ) : null}
                    <Sparkles
                      size={18}
                      strokeWidth={1.75}
                      className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate">AI Workspace</span>
                  </>
                )}
              </NavLink>
            </li>
          </ul>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Audio Studio
          </p>
          <ul className="space-y-1">
            <li>
              <NavLink
                to="/record"
                onClick={onNavigate}
                className={({ isActive }) => linkClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                      />
                    ) : null}
                    <Mic
                      size={18}
                      strokeWidth={1.75}
                      className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate">Audio Recorder</span>
                  </>
                )}
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/library"
                onClick={onNavigate}
                className={() => linkClass(isLibraryActive)}
              >
                <>
                  {isLibraryActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                    />
                  ) : null}
                  <AudioLines
                    size={18}
                    strokeWidth={1.75}
                    className={`shrink-0 ${isLibraryActive ? 'text-accent' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate">Audio Library</span>
                </>
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/text-to-speech"
                onClick={onNavigate}
                className={({ isActive }) => linkClass(isActive)}
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                      />
                    ) : null}
                    <Volume2
                      size={18}
                      strokeWidth={1.75}
                      className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="flex-1 truncate">Text to Speech</span>
                  </>
                )}
              </NavLink>
            </li>
          </ul>
        </div>
      </nav>

      {/* Bottom settings, appearance & user footer */}
      <div className="p-3 border-t border-border space-y-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <NavLink
            to="/settings"
            onClick={onNavigate}
            className={({ isActive }) => `${linkClass(isActive)} flex-1 min-w-0`}
          >
            {({ isActive }) => (
              <>
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-accent rounded-full"
                  />
                ) : null}
                <Settings
                  size={18}
                  strokeWidth={1.75}
                  className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                  aria-hidden="true"
                />
                <span className="truncate">Settings</span>
              </>
            )}
          </NavLink>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Light Studio Paper' : 'Dark Studio Ink'}
            className="p-2 rounded-xl text-ink-secondary hover:text-ink hover:bg-elevated border border-transparent hover:border-border transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer shrink-0"
          >
            {isDark ? (
              <Sun size={17} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon size={17} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface border border-border shadow-[var(--shadow-card)]">
          <div className="w-8 h-8 rounded-full bg-accent-soft text-accent-hover border border-accent/25 text-xs font-semibold flex items-center justify-center shrink-0">
            {initials || 'VN'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-ink truncate">
              {displayName}
            </p>
            <p className="text-[11px] text-ink-muted truncate">
              {displayEmail}
            </p>
          </div>
          {onLogout ? (
            <button
              type="button"
              onClick={onLogout}
              aria-label="Log out"
              title="Log out"
              className="p-1.5 rounded-lg text-ink-secondary hover:text-danger hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
            >
              <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
