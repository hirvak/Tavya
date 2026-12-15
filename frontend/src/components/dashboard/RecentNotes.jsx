import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import TagBadgeList from '../notes/TagBadgeList';
import Badge from '../ui/Badge';
import DashboardEmptyState from './DashboardEmptyState';

export default function RecentNotes({
  notes = [],
  onCreateNote,
  onRecordAudio,
}) {
  const recentList = notes.slice(0, 5);

  return (
    <section aria-labelledby="recent-notes-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2
            id="recent-notes-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Recent notes
          </h2>
          {notes.length > 0 ? (
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {notes.length}
            </span>
          ) : null}
        </div>
        {notes.length > 0 ? (
          <Link
            to="/notes"
            className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded"
          >
            <span>View all</span>
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {recentList.length === 0 ? (
        <DashboardEmptyState
          onCreateNote={onCreateNote}
          onRecordAudio={onRecordAudio}
        />
      ) : (
        <div className="bg-surface border border-border rounded-2xl shadow-[var(--shadow-card)] divide-y divide-border overflow-hidden">
          {recentList.map((note) => {
            const title = note?.title?.trim() || 'Untitled note';
            const preview = getContentPreview(note?.content);
            const dateLabel = formatNoteDate(note?.created_at);
            const isFavourite = Boolean(note?.is_favourite);
            const isStructured = isValidStructuredNote(note);

            return (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                className="group px-5 py-4 flex items-start justify-between gap-4 hover:bg-sunken/55 transition-[background-color] duration-150 ease-in-out"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="font-serif text-base font-semibold text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                      {title}
                    </h3>
                    {isStructured ? (
                      <Badge variant="accent" className="shrink-0">
                        {getNoteContentTypeLabel(note.content_type)}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm text-ink-secondary line-clamp-1">
                    {preview}
                  </p>
                  <TagBadgeList tags={note?.tags} maxVisible={2} className="pt-0.5" />
                </div>

                <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                  <span className="font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {dateLabel}
                  </span>
                  {isFavourite ? (
                    <Star
                      size={16}
                      strokeWidth={1.75}
                      className="fill-warning text-warning shrink-0"
                      aria-label="Favourite note"
                    />
                  ) : (
                    <Star
                      size={16}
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
