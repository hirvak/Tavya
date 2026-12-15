import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, AudioLines, Mic } from 'lucide-react';
import { formatDurationMs, getRecordingSourceMeta } from '../../lib/audio';
import { formatNoteDate } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';

export default function RecentRecordings({
  recordings = [],
  onRecordAudio,
}) {
  const recentList = recordings.slice(0, 4);

  return (
    <section aria-labelledby="recent-recordings-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-2.5">
          <h2
            id="recent-recordings-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Recent recordings
          </h2>
          {recordings.length > 0 ? (
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {recordings.length}
            </span>
          ) : null}
        </div>
        <Link
          to="/library"
          className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded"
        >
          <span>Library</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      {recentList.length === 0 ? (
        <EmptyState
          icon={AudioLines}
          title="No recordings yet"
          description="Record a voice memo or upload audio to transcribe it into searchable notes."
          action={
            onRecordAudio ? (
              <Button variant="secondary" leftIcon={Mic} onClick={onRecordAudio}>
                Open Audio Studio
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="bg-surface border border-border rounded-2xl shadow-[var(--shadow-card)] divide-y divide-border overflow-hidden">
          {recentList.map((recording) => {
            const title = recording?.title?.trim() || 'Untitled recording';
            const durationLabel = formatDurationMs(
              Math.round((recording?.duration || 0) * 1000)
            );
            const sourceMeta = getRecordingSourceMeta(recording?.source);
            const dateLabel = formatNoteDate(recording?.created_at);

            return (
              <Link
                key={recording.id}
                to={`/recordings/${recording.id}`}
                className="group px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-sunken/55 transition-[background-color] duration-150 ease-in-out"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-sage-soft border border-sage-border text-sage flex items-center justify-center shrink-0">
                    <AudioLines size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                      {title}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <span className="font-mono text-[11px] tabular-nums">
                        {durationLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{dateLabel}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={sourceMeta.variant} className="hidden sm:inline-flex">
                    {sourceMeta.label}
                  </Badge>
                  <ArrowUpRight
                    size={15}
                    strokeWidth={1.75}
                    className="text-ink-muted group-hover:text-accent transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
