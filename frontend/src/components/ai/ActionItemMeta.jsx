import { Link } from 'react-router-dom';
import {
  AudioLines,
  Calendar,
  Clock,
  FileText,
  Quote,
  User,
} from 'lucide-react';
import { formatDurationMs } from '../../lib/audio';
import Badge from '../ui/Badge';

const PRIORITY_STYLES = {
  high: { label: 'High priority', variant: 'danger' },
  medium: { label: 'Medium priority', variant: 'warning' },
  low: { label: 'Low priority', variant: 'neutral' },
};

export function PriorityBadge({ priority = 'medium' }) {
  const meta = PRIORITY_STYLES[priority] || PRIORITY_STYLES.medium;
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export function ActionItemMetadata({
  item,
  noteTitle = '',
  recordingTitle = '',
}) {
  const hasStartSec =
    typeof item?.start_sec === 'number' && Number.isFinite(item.start_sec);
  const hasEndSec =
    typeof item?.end_sec === 'number' && Number.isFinite(item.end_sec);

  const recordingHref = item?.recording_id
    ? hasStartSec
      ? `/recordings/${item.recording_id}?t=${Math.max(
          0,
          Math.floor(item.start_sec * 1000)
        )}`
      : `/recordings/${item.recording_id}`
    : null;

  const resolvedRecordingLabel =
    item?.recording_title ||
    recordingTitle ||
    (item?.recording_id ? `Recording #${item.recording_id}` : '');

  const resolvedNoteLabel =
    noteTitle || (item?.note_id ? `Note #${item.note_id}` : '');

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <PriorityBadge priority={item?.priority} />

        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-ink-secondary">
          <User size={12} strokeWidth={1.75} aria-hidden="true" />
          <span>{item?.assignee?.trim() || 'Unassigned'}</span>
        </span>

        {item?.deadline?.trim() ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-ink-secondary">
            <Calendar size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>Due {item.deadline.trim()}</span>
          </span>
        ) : null}

        {item?.note_id ? (
          <Link
            to={`/notes/${item.note_id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-sunken/70 px-2.5 py-0.5 text-ink-secondary hover:text-accent hover:border-accent/40 transition-[color,border-color] duration-150"
          >
            <FileText size={12} strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate max-w-[200px]">{resolvedNoteLabel}</span>
          </Link>
        ) : null}

        {recordingHref ? (
          <Link
            to={recordingHref}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-sunken/70 px-2.5 py-0.5 text-ink-secondary hover:text-accent hover:border-accent/40 transition-[color,border-color] duration-150"
          >
            <AudioLines size={12} strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate max-w-[200px]">
              {resolvedRecordingLabel}
            </span>
            {hasStartSec ? (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-accent pl-1 border-l border-border">
                <Clock size={11} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {formatDurationMs(item.start_sec * 1000)}
                  {hasEndSec
                    ? `–${formatDurationMs(item.end_sec * 1000)}`
                    : ''}
                </span>
              </span>
            ) : null}
          </Link>
        ) : null}
      </div>

      {item?.source_quote?.trim() ? (
        <blockquote className="flex items-start gap-2 rounded-lg border-l-2 border-accent/40 bg-sunken/40 px-3 py-2 text-xs text-ink-secondary italic leading-relaxed">
          <Quote
            size={13}
            strokeWidth={1.75}
            className="shrink-0 mt-0.5 text-ink-muted"
            aria-hidden="true"
          />
          <span className="break-words">“{item.source_quote.trim()}”</span>
        </blockquote>
      ) : null}
    </div>
  );
}
