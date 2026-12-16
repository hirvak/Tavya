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
import Tooltip from '../ui/Tooltip';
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
      'relative flex items-center gap-2.5 rounded-xl px-3 py-2 type-nav-item transition-[color,background-color] duration-150 ease-in-out min-h-10',
      active
        ? 'bg-shell-active text-shell-ink'
        : 'text-shell-muted hover:bg-shell-hover hover:text-shell-ink',
    ].join(' ');

  const renderActiveMarker = (active) =>
    active ? (
      <span
        aria-hidden="true"
        className="absolute top-2 bottom-2 left-1 w-[3px] bg-shell-indicator rounded-full"
      />
    ) : null;

  const workspaceItems = [
    {
      label: 'Dashboard',
      to: '/',
      end: true,
      icon: Home,
      isActiveOverride: null,
    },
    {
      label: 'My Notes',
      to: '/notes',
      icon: FileText,
      isActiveOverride: isNotesActive,
    },
    {
      label: 'Favourites',
      to: '/notes?favourite=true',
      icon: Star,
      isActiveOverride: isFavouritesActive,
    },
    {
      label: 'AI Workspace',
      to: '/ai-workspace',
      icon: Sparkles,
      isActiveOverride: null,
    },
  ];

  const studioItems = [
    {
      label: 'Audio Recorder',
      to: '/record',
      icon: Mic,
      isActiveOverride: null,
    },
    {
      label: 'Audio Library',
      to: '/library',
      icon: AudioLines,
      isActiveOverride: isLibraryActive,
    },
    {
      label: 'Text to Speech',
      to: '/text-to-speech',
      icon: Volume2,
      isActiveOverride: null,
    },
  ];

  const renderNavSection = (title, items) => (
    <div>
      <p className="px-3 mb-2 type-eyebrow text-shell-muted">
        {title}
      </p>
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const useOverride = typeof item.isActiveOverride === 'boolean';

          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={Boolean(item.end)}
                onClick={onNavigate}
                className={
                  useOverride
                    ? () => linkClass(item.isActiveOverride)
                    : ({ isActive }) => linkClass(isActive)
                }
              >
                {({ isActive }) => {
                  const active = useOverride ? item.isActiveOverride : isActive;
                  return (
                    <>
                      {renderActiveMarker(active)}
                      <Icon
                        size={17}
                        strokeWidth={1.75}
                        className={[
                          'shrink-0',
                          active ? 'text-shell-indicator' : 'text-shell-muted',
                        ].join(' ')}
                        aria-hidden="true"
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                    </>
                  );
                }}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <aside
      aria-label="Sidebar"
      className={[
        'shell-surface flex flex-col h-full text-shell-ink',
        onCloseMobile
          ? 'w-[248px] bg-shell bg-[image:var(--gradient-shell)] border-r border-shell-border'
          : 'w-[218px] lg:bg-transparent',
      ].join(' ')}
    >
      {/* Brand header */}
      <div className="h-16 flex items-center justify-between px-3.5 border-b border-shell-border shrink-0">
        <NavLink
          to="/"
          onClick={onNavigate}
          aria-label="VoiceNote home"
          className="rounded-lg inline-flex items-center"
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

      {/* Navigation sections */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5"
      >
        {renderNavSection('Workspace', workspaceItems)}
        {renderNavSection('Audio Studio', studioItems)}
      </nav>

      {/* Bottom settings, appearance & user footer */}
      <div className="border-t border-shell-border p-2.5 space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <NavLink
              to="/settings"
              onClick={onNavigate}
              className={({ isActive }) => linkClass(isActive)}
            >
              {({ isActive }) => (
                <>
                  {renderActiveMarker(isActive)}
                  <Settings
                    size={17}
                    strokeWidth={1.75}
                    className={[
                      'shrink-0',
                      isActive ? 'text-shell-indicator' : 'text-shell-muted',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <span className="truncate">Settings</span>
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
            {initials || 'VN'}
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
