import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import DashboardEmptyState from './DashboardEmptyState';

export default function RecentNotes({ notes = [], onCreateNote }) {
  const recentList = notes.slice(0, 5);

  return (
    <section aria-labelledby="recent-notes-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="recent-notes-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Recent notes
        </h2>
        {notes.length > 0 ? (
          <Link
            to="/notes"
            className="text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out"
          >
            View all
          </Link>
        ) : null}
      </div>

      {recentList.length === 0 ? (
        <DashboardEmptyState onCreateNote={onCreateNote} />
      ) : (
        <div className="bg-surface border border-border rounded-xl divide-y divide-border">
          {recentList.map((note) => {
            const title = note?.title?.trim() || 'Untitled note';
            const preview = getContentPreview(note?.content);
            const dateLabel = formatNoteDate(note?.created_at);
            const isFavourite = Boolean(note?.is_favourite);

            return (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-sunken/60 transition-[background-color] duration-150 ease-in-out first:rounded-t-xl last:rounded-b-xl"
              >
                <div className="min-w-0 space-y-1">
                  <h3 className="font-serif text-base font-semibold text-ink truncate">
                    {title}
                  </h3>
                  <p className="text-sm text-ink-secondary line-clamp-1">
                    {preview}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 pt-0.5">
                  <span className="text-xs text-ink-muted whitespace-nowrap">
                    {dateLabel}
                  </span>
                  {isFavourite ? (
                    <Star
                      size={18}
                      strokeWidth={1.75}
                      className="fill-warning text-warning shrink-0"
                      aria-label="Favourite note"
                    />
                  ) : (
                    <Star
                      size={18}
                      strokeWidth={1.75}
                      className="text-border shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
