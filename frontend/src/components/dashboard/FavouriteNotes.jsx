import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import EmptyState from '../ui/EmptyState';

export default function FavouriteNotes({ notes = [] }) {
  const favourites = notes.filter((note) => Boolean(note?.is_favourite));
  const previewFavourites = favourites.slice(0, 4);

  return (
    <section aria-labelledby="favourites-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="favourites-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Favourites
        </h2>
        {favourites.length > 0 ? (
          <Link
            to="/notes?favourite=true"
            className="text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out"
          >
            View all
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {previewFavourites.map((note) => {
            const title = note?.title?.trim() || 'Untitled note';
            const preview = getContentPreview(note?.content, 90);
            const dateLabel = formatNoteDate(note?.created_at);

            return (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                className="bg-surface border border-border hover:border-ink-muted rounded-xl p-4 space-y-2 transition-[border-color] duration-150 ease-in-out"
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-serif text-base font-semibold text-ink truncate">
                    {title}
                  </h3>
                  <Star
                    size={18}
                    strokeWidth={1.75}
                    className="fill-warning text-warning shrink-0"
                    aria-label="Favourite note"
                  />
                </div>
                <p className="text-sm text-ink-secondary line-clamp-2">
                  {preview}
                </p>
                <p className="text-xs text-ink-muted pt-1">{dateLabel}</p>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
