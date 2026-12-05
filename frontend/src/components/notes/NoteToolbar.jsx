import { LayoutGrid, List, Search, Star, X } from 'lucide-react';
import Input from '../ui/Input';

export default function NoteToolbar({
  searchValue,
  onSearchChange,
  onClearSearch,
  showFavouritesOnly,
  onFilterChange,
  viewMode,
  onViewModeChange,
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex-1 max-w-md">
        <Input
          type="search"
          aria-label="Filter notes by title or content"
          placeholder="Search notes by title or content..."
          leftIcon={Search}
          value={searchValue}
          onChange={(e) => onSearchChange?.(e.target.value)}
          rightElement={
            searchValue ? (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="Clear search"
                className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null
          }
        />
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2">
        {/* Filter chips */}
        <div
          role="group"
          aria-label="Filter notes"
          className="inline-flex items-center p-1 bg-sunken border border-border rounded-lg gap-1"
        >
          <button
            type="button"
            aria-pressed={!showFavouritesOnly}
            onClick={() => onFilterChange?.(false)}
            className={[
              'px-3 h-8 rounded-md text-xs font-medium transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              !showFavouritesOnly
                ? 'bg-surface text-ink border border-border'
                : 'text-ink-secondary hover:text-ink border border-transparent',
            ].join(' ')}
          >
            All Notes
          </button>
          <button
            type="button"
            aria-pressed={showFavouritesOnly}
            onClick={() => onFilterChange?.(true)}
            className={[
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-md text-xs font-medium transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              showFavouritesOnly
                ? 'bg-surface text-ink border border-border'
                : 'text-ink-secondary hover:text-ink border border-transparent',
            ].join(' ')}
          >
            <Star
              size={14}
              strokeWidth={1.75}
              className={
                showFavouritesOnly
                  ? 'fill-warning text-warning'
                  : 'text-ink-muted'
              }
              aria-hidden="true"
            />
            <span>Favourites</span>
          </button>
        </div>

        {/* Grid / List toggle */}
        <div
          role="group"
          aria-label="Layout view"
          className="inline-flex items-center p-1 bg-sunken border border-border rounded-lg gap-1"
        >
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={viewMode === 'grid'}
            onClick={() => onViewModeChange?.('grid')}
            className={[
              'p-1.5 rounded-md transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              viewMode === 'grid'
                ? 'bg-surface text-ink border border-border'
                : 'text-ink-muted hover:text-ink border border-transparent',
            ].join(' ')}
          >
            <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="List view"
            aria-pressed={viewMode === 'list'}
            onClick={() => onViewModeChange?.('list')}
            className={[
              'p-1.5 rounded-md transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              viewMode === 'list'
                ? 'bg-surface text-ink border border-border'
                : 'text-ink-muted hover:text-ink border border-transparent',
            ].join(' ')}
          >
            <List size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
