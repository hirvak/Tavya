import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import CommandPalette from './CommandPalette';
import MobileBottomNav from './MobileBottomNav';
import MobileDrawer from './MobileDrawer';
import ShortcutsModal from './ShortcutsModal';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const urlSearchQuery =
    location.pathname === '/notes'
      ? new URLSearchParams(location.search).get('q') || ''
      : '';
  const [searchQuery, setSearchQuery] = useState(urlSearchQuery);

  useEffect(() => {
    setSearchQuery(urlSearchQuery);
  }, [urlSearchQuery]);

  // Global shortcuts: Ctrl/Cmd+K for Command Palette, ? for Shortcuts modal
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented) return;

      const isCommandPaletteCombo =
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k';

      if (isCommandPaletteCombo) {
        if (commandPaletteOpen) {
          event.preventDefault();
          setCommandPaletteOpen(false);
          return;
        }
        if (
          shortcutsOpen ||
          document.querySelector('[role="dialog"][aria-modal="true"]')
        ) {
          return;
        }
        event.preventDefault();
        setMobileMenuOpen(false);
        setCommandPaletteOpen(true);
        return;
      }

      if (
        event.key === '?' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        if (
          commandPaletteOpen ||
          shortcutsOpen ||
          document.querySelector('[role="dialog"][aria-modal="true"]')
        ) {
          return;
        }

        const target = event.target;
        if (
          target instanceof Element &&
          (target.isContentEditable ||
            target.closest(
              'input, textarea, select, [contenteditable="true"], [contenteditable=""], button, a, [role="button"], [role="dialog"]'
            ))
        ) {
          return;
        }

        event.preventDefault();
        setMobileMenuOpen(false);
        setShortcutsOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [commandPaletteOpen, shortcutsOpen]);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    setCommandPaletteOpen(false);
    setShortcutsOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const handleNewNote = () => {
    setMobileMenuOpen(false);
    navigate('/notes/new');
  };

  const handleRecordAudio = () => {
    setMobileMenuOpen(false);
    navigate('/record');
  };

  const handleSearchChange = (value) => {
    setSearchQuery(value);
  };

  const handleSearchSubmit = (value) => {
    const trimmed = value.trim();
    const next = new URLSearchParams();
    if (trimmed) {
      next.set('q', trimmed);
    }
    navigate(`/notes${next.toString() ? `?${next.toString()}` : ''}`);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-paper lg:bg-shell lg:bg-[image:var(--gradient-shell)] text-ink lg:p-3 lg:gap-3">
      {/* Desktop fixed-width dark shell sidebar */}
      <div className="hidden lg:block shrink-0 z-20">
        <div className="sticky top-3 h-[calc(100vh-1.5rem)]">
          <Sidebar user={user} onLogout={handleLogout} />
        </div>
      </div>

      {/* Mobile slide-in More drawer */}
      <MobileDrawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
      />

      {/* Inset light/dark workspace content panel */}
      <div className="flex-1 flex flex-col min-w-0 bg-paper bg-[image:var(--gradient-canvas)] lg:rounded-[24px] lg:border lg:border-shell-border/50 overflow-x-clip lg:shadow-[var(--shadow-overlay)]">
        <Topbar
          onOpenCommandPalette={() => {
            setMobileMenuOpen(false);
            setShortcutsOpen(false);
            setCommandPaletteOpen(true);
          }}
          onOpenShortcuts={() => {
            setMobileMenuOpen(false);
            setCommandPaletteOpen(false);
            setShortcutsOpen(true);
          }}
          searchValue={searchQuery}
          onSearchChange={handleSearchChange}
          onSearchSubmit={handleSearchSubmit}
          onNewNote={handleNewNote}
          onRecordAudio={handleRecordAudio}
        />

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:p-8 py-6 pb-24 lg:pb-8">
          {children || <Outlet />}
        </main>
      </div>

      {/* Mobile bottom navigation bar */}
      <MobileBottomNav
        isMoreOpen={mobileMenuOpen}
        onOpenMore={() => {
          setCommandPaletteOpen(false);
          setShortcutsOpen(false);
          setMobileMenuOpen(true);
        }}
      />

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onOpenShortcuts={() => {
          setCommandPaletteOpen(false);
          setShortcutsOpen(true);
        }}
      />

      <ShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
