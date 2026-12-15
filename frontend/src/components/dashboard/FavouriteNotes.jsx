import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import EmptyState from '../ui/EmptyState';

export default function FavouriteNotes({ notes = [] }) {
  const favourites = notes.filter((note) => Boolean(note?.is_favourite));
  const previewFavourites = favourites.slice(0, 4);

  return (
    <section aria-labelledby="favourites-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2
            id="favourites-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Favourites
          </h2>
          {favourites.length > 0 ? (
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {favourites.length}
            </span>
          ) : null}
        </div>
        {favourites.length > 0 ? (
          <Link
            to="/notes?favourite=true"
            className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded"
          >
            <span>View all</span>
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {previewFavourites.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No favourite notes yet"
          description="Star a note to keep your most important thoughts close."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {previewFavourites.map((note) => {
            const title = note?.title?.trim() || 'Untitled note';
            const preview = getContentPreview(note?.content, 95);
            const dateLabel = formatNoteDate(note?.created_at);
            const isStructured = isValidStructuredNote(note);

            return (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                className="group bg-surface border border-border hover:border-ink-muted/70 rounded-2xl p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] flex flex-col justify-between gap-3 transition-[border-color,box-shadow] duration-150 ease-in-out"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-serif text-base font-semibold text-ink group-hover:text-accent transition-[color] duration-150 line-clamp-1">
                      {title}
                    </h3>
                    <Star
                      size={16}
                      strokeWidth={1.75}
                      className="fill-warning text-warning shrink-0 mt-0.5"
                      aria-label="Favourite note"
                    />
                  </div>
                  <p className="text-sm text-ink-secondary line-clamp-2 leading-relaxed">
                    {preview}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                  <span className="font-mono text-[11px] text-ink-muted">
                    {dateLabel}
                  </span>
                  {isStructured ? (
                    <Badge variant="sage" className="shrink-0">
                      {getNoteContentTypeLabel(note.content_type)}
                    </Badge>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
