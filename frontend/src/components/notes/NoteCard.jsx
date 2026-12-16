import { Link } from 'react-router-dom';
import { AudioLines, FileText, Sparkles, Trash2 } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import Card from '../ui/Card';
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
  const hasRecording = Boolean(note?.recording_id);
  const sourceBadge = isStructured
    ? {
        variant: 'ai',
        icon: Sparkles,
        label: getNoteContentTypeLabel(note.content_type),
      }
    : hasRecording
    ? {
        variant: 'accent',
        icon: AudioLines,
        label: 'Transcript',
      }
    : {
        variant: 'neutral',
        icon: FileText,
        label: 'Note',
      };
  const SourceIcon = sourceBadge.icon;
  const preview = getContentPreview(note?.content, viewMode === 'list' ? 140 : 160);
  const dateLabel = formatNoteDate(note?.updated_at || note?.created_at);

  const handleDeleteClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    onRequestDelete?.(note);
  };

  if (viewMode === 'list') {
    return (
      <Card
        as="article"
        variant="list"
        padding="none"
        className="group"
      >
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <Link
            to={`/notes/${note.id}`}
            className="flex-1 min-w-0 space-y-1.5 rounded-lg"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="type-card-title text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                {title}
              </h3>
              <Badge variant={sourceBadge.variant} className="shrink-0">
                <SourceIcon size={11} strokeWidth={1.8} aria-hidden="true" />
                <span>{sourceBadge.label}</span>
              </Badge>
            </div>
            <p className="type-body-sm text-ink-secondary line-clamp-1">{preview}</p>
            <TagBadgeList tags={note?.tags} maxVisible={4} className="pt-0.5" />
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline type-caption tabular-nums whitespace-nowrap mr-1">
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
              className="p-1.5 rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card
      as="article"
      padding="md"
      hoverable
      className="group h-full flex flex-col justify-between gap-3"
    >
      <Link
        to={`/notes/${note.id}`}
        className="flex-1 space-y-2.5 rounded-lg"
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Badge variant={sourceBadge.variant} dot>
              <span>{sourceBadge.label}</span>
            </Badge>
          </div>
          <h3 className="type-card-title text-ink group-hover:text-accent transition-[color] duration-150 line-clamp-2 break-words">
            {title}
          </h3>
        </div>
        <p className="type-body-sm text-ink-secondary line-clamp-3">
          {preview}
        </p>
        <TagBadgeList tags={note?.tags} maxVisible={3} className="pt-0.5" />
      </Link>

      <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2">
        <span className="type-caption tabular-nums">{dateLabel}</span>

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
            className="p-1.5 rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </Card>
  );
}
