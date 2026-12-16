import { Command, HelpCircle, Mic, Plus, Search } from 'lucide-react';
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
  onOpenCommandPalette,
  onOpenShortcuts,
  searchValue = '',
  onSearchChange,
  onSearchSubmit,
  onNewNote,
  onRecordAudio,
}) {
  const paletteShortcut = getPaletteShortcutLabel();

  const handleFormSubmit = (event) => {
    event.preventDefault();
    onSearchSubmit?.(searchValue);
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-paper/72 backdrop-blur-md border-b border-border lg:rounded-t-[24px] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
      <form
        onSubmit={handleFormSubmit}
        className="flex-1 min-w-0 max-w-md"
      >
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

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {typeof onOpenCommandPalette === 'function' ? (
          <Tooltip
            content="Open command palette"
            shortcut={paletteShortcut}
            side="bottom"
            align="end"
          >
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label={`Open command palette (${paletteShortcut})`}
              className="inline-flex items-center justify-center gap-2 min-w-10 min-h-10 py-2 px-2.5 sm:px-3 rounded-[12px] border border-border bg-surface type-label text-ink-secondary hover:text-ink hover:border-border-strong transition-[color,border-color] duration-150 cursor-pointer shrink-0"
            >
              <Command size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden md:inline">Commands</span>
              <kbd className="hidden xl:inline-block rounded border border-border bg-sunken px-1.5 py-0.5 type-mono text-ink-muted">
                {paletteShortcut}
              </kbd>
            </button>
          </Tooltip>
        ) : null}

        {typeof onOpenShortcuts === 'function' ? (
          <Tooltip
            content="Keyboard shortcuts"
            shortcut="?"
            side="bottom"
            align="end"
          >
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Show keyboard shortcuts"
              className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-[12px] border border-border bg-surface text-ink-secondary hover:text-ink hover:border-border-strong transition-[color,border-color] duration-150 cursor-pointer shrink-0"
            >
              <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Tooltip>
        ) : null}

        {typeof onRecordAudio === 'function' ? (
          <Tooltip content="Record audio" side="bottom" align="end">
            <Button
              variant="record"
              size="md"
              leftIcon={Mic}
              onClick={onRecordAudio}
              aria-label="Record audio"
              className="hidden sm:inline-flex px-3 lg:px-3.5 [&>span]:hidden md:[&>span]:inline"
            >
              Record
            </Button>
          </Tooltip>
        ) : null}

        <Tooltip content="New note" side="bottom" align="end">
          <Button
            variant="primary"
            size="md"
            leftIcon={Plus}
            onClick={onNewNote}
            aria-label="New note"
            className="w-10 px-0 sm:w-auto sm:px-3.5 lg:px-4 [&>span]:hidden sm:[&>span]:inline"
          >
            New note
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}
