import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, AudioLines, Mic } from 'lucide-react';
import {
  formatDurationMs,
  formatTranscriptLanguageLabel,
  getRecordingSourceMeta,
} from '../../lib/audio';
import { formatNoteDate } from '../../lib/formatDate';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { CountBadge, Pill } from '../ui/Badge';
import EmptyState from '../ui/EmptyState';

const STATUS_PILL_MAP = {
  completed: { label: 'Ready', variant: 'success' },
  processing: { label: 'Transcribing', variant: 'accent' },
  pending: { label: 'Pending', variant: 'warning' },
  failed: { label: 'Failed', variant: 'danger' },
};

export default function RecentRecordings({
  recordings = [],
  onRecordAudio,
}) {
  const recentList = recordings.slice(0, 5);

  return (
    <section aria-labelledby="recent-recordings-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <h2
            id="recent-recordings-heading"
            className="type-section-title text-ink"
          >
            Recent activity
          </h2>
          {recordings.length > 0 ? (
            <CountBadge>{recordings.length}</CountBadge>
          ) : null}
        </div>
        <Link
          to="/library"
          className="inline-flex items-center gap-1 type-link text-accent hover:text-accent-hover transition-[color] duration-150 rounded"
        >
          <span>Library</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      {recentList.length === 0 ? (
        <EmptyState
          compact
          icon={AudioLines}
          title="No recordings yet"
          description="Record a voice memo or upload audio to transcribe it into searchable notes."
          action={
            onRecordAudio ? (
              <Button variant="record" size="sm" leftIcon={Mic} onClick={onRecordAudio}>
                Open Recorder
              </Button>
            ) : null
          }
        />
      ) : (
        <Card
          variant="standard"
          className="!p-0 divide-y divide-border overflow-hidden"
        >
          {recentList.map((recording) => {
            const title = recording?.title?.trim() || 'Untitled recording';
            const durationLabel = formatDurationMs(
              Math.round((recording?.duration || 0) * 1000)
            );
            const sourceMeta = getRecordingSourceMeta(recording?.source);
            const dateLabel = formatNoteDate(recording?.created_at);
            const statusMeta = recording?.transcription_status
              ? STATUS_PILL_MAP[recording.transcription_status] || null
              : null;
            const languageLabel = recording?.transcription_language
              ? formatTranscriptLanguageLabel(recording.transcription_language)
              : null;

            return (
              <Link
                key={recording.id}
                to={`/recordings/${recording.id}`}
                className="group px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-sunken/55 transition-[background-color] duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-accent-soft border border-accent/20 text-accent-hover flex items-center justify-center shrink-0">
                    <AudioLines size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="type-card-title text-ink group-hover:text-accent transition-[color] duration-150 truncate">
                      {title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 type-caption">
                      <span className="type-mono text-ink-secondary">
                        {durationLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{sourceMeta.label}</span>
                      {languageLabel ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{languageLabel}</span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className="truncate tabular-nums">{dateLabel}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {statusMeta ? (
                    <Pill variant={statusMeta.variant} dot>
                      {statusMeta.label}
                    </Pill>
                  ) : null}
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
        </Card>
      )}
    </section>
  );
}
