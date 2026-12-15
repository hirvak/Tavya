import { Menu, Plus, Search } from 'lucide-react';
import Button from '../ui/Button';
import Input from '../ui/Input';

export default function Topbar({
  onOpenMobileMenu,
  searchValue = '',
  onSearchChange,
  onSearchSubmit,
  onNewNote,
}) {
  const handleFormSubmit = (event) => {
    event.preventDefault();
    onSearchSubmit?.(searchValue);
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-paper/90 backdrop-blur-sm border-b border-border px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 flex-1 max-w-md">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-lg text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>

        <form onSubmit={handleFormSubmit} className="w-full">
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

      <div className="hidden sm:flex items-center gap-2 shrink-0">
        <Button variant="primary" size="md" leftIcon={Plus} onClick={onNewNote}>
          New note
        </Button>
      </div>
    </header>
  );
}
