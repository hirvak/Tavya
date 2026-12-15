import { LayoutGrid, List, Search, Star, Tag as TagIcon, X } from 'lucide-react';
import Input from '../ui/Input';

export default function NoteToolbar({
  searchValue,
  onSearchChange,
  onClearSearch,
  showFavouritesOnly,
  onFilterChange,
  tags = [],
  selectedTagId = null,
  onTagFilterChange,
  viewMode,
  onViewModeChange,
}) {
  return (
    <div className="bg-sunken/60 border border-border rounded-2xl p-3.5 sm:p-4 space-y-3">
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
          className="inline-flex items-center p-1 bg-surface border border-border rounded-xl gap-1"
        >
          <button
            type="button"
            aria-pressed={!showFavouritesOnly}
            onClick={() => onFilterChange?.(false)}
            className={[
              'px-3 h-8 rounded-lg text-xs font-medium transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              !showFavouritesOnly
                ? 'bg-accent-soft text-accent-hover border border-accent/25'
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
              'inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              showFavouritesOnly
                ? 'bg-accent-soft text-accent-hover border border-accent/25'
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
          className="inline-flex items-center p-1 bg-surface border border-border rounded-xl gap-1"
        >
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={viewMode === 'grid'}
            onClick={() => onViewModeChange?.('grid')}
            className={[
              'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              viewMode === 'grid'
                ? 'bg-sunken text-ink border border-border'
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
              'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
              viewMode === 'list'
                ? 'bg-sunken text-ink border border-border'
                : 'text-ink-muted hover:text-ink border border-transparent',
            ].join(' ')}
          >
            <List size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>

      {tags.length > 0 || selectedTagId !== null ? (
        <div
          role="group"
          aria-label="Filter notes by tag"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted mr-1">
            <TagIcon size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Tag:</span>
          </span>
          <button
            type="button"
            aria-pressed={selectedTagId === null}
            onClick={() => onTagFilterChange?.(null)}
            className={[
              'px-2.5 h-7 rounded-full border text-xs font-medium transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
              selectedTagId === null
                ? 'bg-accent-soft border-accent text-accent-hover'
                : 'bg-surface border-border text-ink-secondary hover:text-ink hover:border-ink-muted',
            ].join(' ')}
          >
            All tags
          </button>
          {tags.map((tag) => {
            const isActive = selectedTagId === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onTagFilterChange?.(isActive ? null : tag.id)}
                className={[
                  'px-2.5 h-7 rounded-full border text-xs font-medium transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                  isActive
                    ? 'bg-accent-soft border-accent text-accent-hover'
                    : 'bg-surface border-border text-ink-secondary hover:text-ink hover:border-ink-muted',
                ].join(' ')}
              >
                {tag.name}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
