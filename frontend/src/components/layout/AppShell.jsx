import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import CommandPalette from './CommandPalette';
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
    <div className="min-h-screen flex bg-paper text-ink">
      {/* Desktop fixed-width 252px sidebar */}
      <div className="hidden lg:block shrink-0">
        <div className="sticky top-0 h-screen">
          <Sidebar user={user} onLogout={handleLogout} />
        </div>
      </div>

      {/* Mobile slide-in drawer */}
      <MobileDrawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        user={user}
        onLogout={handleLogout}
      />

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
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
        />

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8 pb-24 sm:pb-10">
          {children || <Outlet />}
        </main>
      </div>

      {/* Mobile floating New note button (bottom-right) */}
      <button
        type="button"
        onClick={handleNewNote}
        aria-label="New note"
        className="sm:hidden fixed bottom-5 right-5 z-40 h-11 px-4 rounded-full bg-accent text-on-accent hover:bg-accent-hover transition-[color,background-color] duration-150 ease-in-out inline-flex items-center gap-2 font-medium text-sm border border-transparent cursor-pointer"
      >
        <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>New note</span>
      </button>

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
