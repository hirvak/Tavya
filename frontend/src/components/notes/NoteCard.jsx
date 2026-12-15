import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import FavouriteButton from './FavouriteButton';
import TagBadgeList from './TagBadgeList';

export default function NoteCard({
  note,
  viewMode = 'grid',
  isTogglingFavourite = false,
  onToggleFavourite,
  onRequestDelete,
}) {
  const title = note?.title?.trim() || 'Untitled note';
  const isStructured = isValidStructuredNote(note);
  const preview = getContentPreview(note?.content, viewMode === 'list' ? 140 : 180);
  const dateLabel = formatNoteDate(note?.updated_at || note?.created_at);

  const handleDeleteClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    onRequestDelete?.(note);
  };

  if (viewMode === 'list') {
    return (
      <article className="group bg-surface border border-border hover:border-ink-muted/75 rounded-2xl shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-[border-color,box-shadow] duration-150 ease-in-out">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <Link
            to={`/notes/${note.id}`}
            className="flex-1 min-w-0 space-y-1 rounded-lg"
          >
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="font-serif text-lg font-semibold text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                {title}
              </h3>
              {isStructured ? (
                <Badge variant="accent" className="shrink-0">
                  {getNoteContentTypeLabel(note.content_type)}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-ink-secondary line-clamp-1">{preview}</p>
            <TagBadgeList tags={note?.tags} maxVisible={4} className="pt-1" />
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono text-[11px] text-ink-muted whitespace-nowrap mr-1">
              {dateLabel}
            </span>
            <FavouriteButton
              isFavourite={Boolean(note?.is_favourite)}
              loading={isTogglingFavourite}
              onToggle={() => onToggleFavourite?.(note)}
            />
            <button
              type="button"
              onClick={handleDeleteClick}
              aria-label={`Delete ${title}`}
              title="Delete note"
              className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group bg-surface border border-border hover:border-ink-muted/75 rounded-2xl p-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-150 ease-in-out">
      <Link
        to={`/notes/${note.id}`}
        className="flex-1 space-y-2 rounded-lg"
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold text-ink group-hover:text-accent transition-[color] duration-150 line-clamp-2 leading-snug">
            {title}
          </h3>
          {isStructured ? (
            <Badge variant="accent" className="shrink-0">
              {getNoteContentTypeLabel(note.content_type)}
            </Badge>
          ) : null}
        </div>
        <p className="text-sm text-ink-secondary leading-relaxed line-clamp-3">
          {preview}
        </p>
        <TagBadgeList tags={note?.tags} maxVisible={3} className="pt-1" />
      </Link>

      <div className="pt-2.5 border-t border-border/70 flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-ink-muted">{dateLabel}</span>

        <div className="flex items-center gap-1">
          <FavouriteButton
            isFavourite={Boolean(note?.is_favourite)}
            loading={isTogglingFavourite}
            onToggle={() => onToggleFavourite?.(note)}
          />
          <button
            type="button"
            onClick={handleDeleteClick}
            aria-label={`Delete ${title}`}
            title="Delete note"
            className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
