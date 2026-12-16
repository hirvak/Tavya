import { Command, HelpCircle, Menu, Plus, Search } from 'lucide-react';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Tooltip from '../ui/Tooltip';

function getPaletteShortcutLabel() {
  if (
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')
  ) {
    return '⌘K';
  }
  return 'Ctrl+K';
}

export default function Topbar({
  onOpenMobileMenu,
  onOpenCommandPalette,
  onOpenShortcuts,
  searchValue = '',
  onSearchChange,
  onSearchSubmit,
  onNewNote,
}) {
  const paletteShortcut = getPaletteShortcutLabel();

  const handleFormSubmit = (event) => {
    event.preventDefault();
    onSearchSubmit?.(searchValue);
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-paper/90 backdrop-blur-sm border-b border-border px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
      <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0 max-w-md">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer shrink-0"
        >
          <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>

        <form onSubmit={handleFormSubmit} className="w-full min-w-0">
          <Input
            type="search"
            aria-label="Search notes"
            placeholder="Search notes, transcripts..."
            leftIcon={Search}
            value={searchValue}
            onChange={(e) => onSearchChange?.(e.target.value)}
            className="w-full"
          />
        </form>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {typeof onOpenCommandPalette === 'function' ? (
          <Tooltip content="Open command palette" shortcut={paletteShortcut} side="bottom" align="end">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={`Open command palette (${paletteShortcut})`}
              className="inline-flex items-center gap-2 h-10 px-2.5 sm:px-3 rounded-xl border border-border bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:border-accent/45 transition-[color,border-color] duration-150 cursor-pointer shrink-0"
            >
              <Command size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden md:inline">Commands</span>
              <kbd className="hidden md:inline-block rounded border border-border bg-sunken px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                {paletteShortcut}
              </kbd>
            </button>
          </Tooltip>
        ) : null}

        {typeof onOpenShortcuts === 'function' ? (
          <Tooltip content="Keyboard shortcuts" shortcut="?" side="bottom" align="end">
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Show keyboard shortcuts"
              className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-border bg-surface text-ink-secondary hover:text-ink hover:border-accent/45 transition-[color,border-color] duration-150 cursor-pointer shrink-0"
            >
              <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}

        <Button
          variant="primary"
          size="md"
          leftIcon={Plus}
          onClick={onNewNote}
          className="hidden sm:inline-flex"
        >
          New note
        </Button>
      </div>
    </header>
  );
}
