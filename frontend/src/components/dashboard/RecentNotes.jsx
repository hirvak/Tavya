import { Link } from 'react-router-dom';
import { ArrowRight, Star } from 'lucide-react';
import { getNoteContentTypeLabel, isValidStructuredNote } from '../../lib/aiFormatting';
import { formatNoteDate, getContentPreview } from '../../lib/formatDate';
import TagBadgeList from '../notes/TagBadgeList';
import Card from '../ui/Card';
import { CountBadge, Pill } from '../ui/Badge';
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
        <div className="flex items-center gap-2.5">
          <h2
            id="recent-notes-heading"
            className="type-section-title text-ink"
          >
            Recent notes
          </h2>
          {notes.length > 0 ? (
            <CountBadge>{notes.length}</CountBadge>
          ) : null}
        </div>
        {notes.length > 0 ? (
          <Link
            to="/notes"
            className="inline-flex items-center gap-1 type-link text-accent hover:text-accent-hover transition-[color] duration-150 rounded"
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
        <Card
          variant="standard"
          className="!p-0 divide-y divide-border overflow-hidden"
        >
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
                className="group px-5 py-4 flex items-start justify-between gap-4 hover:bg-sunken/55 transition-[background-color] duration-150"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="type-card-title text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                      {title}
                    </h3>
                    {isStructured ? (
                      <Pill variant="ai" className="shrink-0">
                        {getNoteContentTypeLabel(note.content_type)}
                      </Pill>
                    ) : null}
                  </div>
                  <p className="type-body-sm text-ink-secondary line-clamp-1">
                    {preview}
                  </p>
                  <TagBadgeList tags={note?.tags} maxVisible={2} className="pt-0.5" />
                </div>

                <div className="flex items-center gap-2.5 shrink-0 pt-0.5">
                  <span className="type-caption tabular-nums whitespace-nowrap">
                    {dateLabel}
                  </span>
                  {isFavourite ? (
                    <Star
                      size={16}
                      strokeWidth={1.75}
                      className="fill-accent text-accent shrink-0"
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
        </Card>
      )}
    </section>
  );
}
