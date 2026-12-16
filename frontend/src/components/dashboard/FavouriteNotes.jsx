import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import Card from '../ui/Card';
import { CountBadge, Pill } from '../ui/Badge';
import EmptyState from '../ui/EmptyState';

export default function FavouriteNotes({ notes = [] }) {
  const favourites = notes.filter((note) => Boolean(note?.is_favourite));
  const previewFavourites = favourites.slice(0, 4);

  return (
    <section aria-labelledby="favourites-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <h2
            id="favourites-heading"
            className="type-section-title text-ink"
          >
            Favourites
          </h2>
          {favourites.length > 0 ? (
            <CountBadge>{favourites.length}</CountBadge>
          ) : null}
        </div>
        {favourites.length > 0 ? (
          <Link
            to="/notes?favourite=true"
            className="inline-flex items-center gap-1 type-link text-accent hover:text-accent-hover transition-[color] duration-150 rounded"
          >
            <span>View all</span>
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {previewFavourites.length === 0 ? (
        <EmptyState
          compact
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
                className="group block h-full"
              >
                <Card
                  variant="standard"
                  interactive
                  className="h-full !p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="type-card-title text-ink group-hover:text-accent transition-[color] duration-150 line-clamp-1">
                        {title}
                      </h3>
                      <Star
                        size={15}
                        strokeWidth={1.75}
                        className="fill-accent text-accent shrink-0 mt-0.5"
                        aria-label="Favourite note"
                      />
                    </div>
                    <p className="type-body-sm text-ink-secondary line-clamp-2">
                      {preview}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                    <span className="type-caption tabular-nums">
                      {dateLabel}
                    </span>
                    {isStructured ? (
                      <Pill variant="ai" className="shrink-0">
                        {getNoteContentTypeLabel(note.content_type)}
                      </Pill>
                    ) : null}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
