import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  formatDurationMs,
  formatTranscriptLanguageLabel,
  getRecordingSourceMeta,
} from '../../lib/audio';
import { formatNoteDate } from '../../lib/formatDate';
import Card from '../ui/Card';
import { Pill } from '../ui/Badge';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const STATUS_META = {
  pending: {
    label: 'Pending',
    variant: 'warning',
  },
  processing: {
    label: 'Transcribing',
    variant: 'accent',
  },
  completed: {
    label: 'Ready',
    variant: 'success',
  },
  failed: {
    label: 'Failed',
    variant: 'danger',
  },
};

function getStatusMeta(status) {
  if (!status) {
    return {
      label: 'Untranscribed',
      variant: 'neutral',
    };
  }
  return (
    STATUS_META[status] || {
      label: status,
      variant: 'neutral',
    }
  );
}

export default function RecordingCard({
  recording,
  viewMode = 'grid',
  player,
  isActionLoading = false,
  onTogglePlay,
  onSeek,
  onStartTranscription,
  onRetryTranscription,
  onRequestRename,
  onRequestDelete,
}) {
  const title = recording.title?.trim() || 'Untitled recording';
  const durationLabel = formatDurationMs(
    Math.round((recording.duration || 0) * 1000)
  );
  const dateLabel = formatNoteDate(recording.created_at);
  const sourceMeta = getRecordingSourceMeta(recording.source);
  const status = recording.transcription_status;
  const statusMeta = getStatusMeta(status);
  const isTts = recording.source === 'tts';

  const languageLabel = recording.transcription_language
    ? formatTranscriptLanguageLabel(recording.transcription_language)
    : null;

  const isActiveAudio = player?.activeRecordingId === recording.id;
  const isLoadingAudio = player?.loadingId === recording.id;
  const isPlayingThis = isActiveAudio && Boolean(player?.isPlaying);
  const hasAudioError = player?.audioErrorId === recording.id;
  const totalMs = Math.max(
    isActiveAudio && player?.durationMs > 0
      ? player.durationMs
      : Math.round((recording.duration || 0) * 1000),
    100
  );
  const currentMs = isActiveAudio ? player?.currentTimeMs || 0 : 0;

  const renderStatusPill = () => (
    <Pill variant={statusMeta.variant} dot className="shrink-0">
      {statusMeta.label}
    </Pill>
  );

  const renderMetadataLine = () => (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-secondary leading-snug">
      <span>{sourceMeta.label}</span>
      {languageLabel ? (
        <>
          <span aria-hidden="true" className="text-ink-muted/60">
            ·
          </span>
          <span>{languageLabel}</span>
        </>
      ) : null}
      {recording.enable_diarization ? (
        <>
          <span aria-hidden="true" className="text-ink-muted/60">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-ink-muted">
            <Users size={11} strokeWidth={1.75} aria-hidden="true" />
            <span>Speakers</span>
          </span>
        </>
      ) : null}
    </div>
  );

  const renderPrimaryAction = () => {
    if (!status) {
      return (
        <Button
          type="button"
          variant="primary"
          size="sm"
          leftIcon={Sparkles}
          loading={isActionLoading}
          onClick={() => onStartTranscription?.(recording)}
        >
          Transcribe
        </Button>
      );
    }

    if (status === 'pending' || status === 'processing') {
      return (
        <Link
          to={`/recordings/${recording.id}`}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-accent-soft text-accent-hover border border-accent/25 hover:bg-accent/15 text-xs font-medium transition-[color,background-color] duration-150"
        >
          <span>Continue</span>
          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      );
    }

    if (status === 'failed') {
      return (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={RotateCcw}
          loading={isActionLoading}
          onClick={() => onRetryTranscription?.(recording)}
        >
          Retry
        </Button>
      );
    }

    return (
      <Link
        to={`/recordings/${recording.id}`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded py-1"
      >
        <span>Open</span>
        <ArrowRight size={14} strokeWidth={1.85} aria-hidden="true" />
      </Link>
    );
  };

  const renderInlineScrubber = () => {
    if (!isActiveAudio) return null;

    return (
      <div className="rounded-lg bg-sunken/80 border border-border px-2.5 py-2 space-y-1 animate-studio-fade">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTogglePlay?.(recording)}
            disabled={isLoadingAudio}
            aria-label={isPlayingThis ? 'Pause audio' : 'Play audio'}
            className="w-6 h-6 rounded-md bg-surface border border-border text-ink hover:text-accent flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isLoadingAudio ? (
              <Loader2 size={12} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            ) : isPlayingThis ? (
              <Pause size={12} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Play size={12} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={totalMs}
            value={Math.min(currentMs, totalMs)}
            disabled={isLoadingAudio}
            onChange={(e) => onSeek?.(recording.id, Number(e.target.value))}
            aria-label={`Seek playback for ${title}`}
            className="flex-1 min-w-0 accent-accent cursor-pointer disabled:cursor-not-allowed"
          />

          <span className="type-mono text-ink-secondary whitespace-nowrap">
            {formatDurationMs(currentMs)} / {formatDurationMs(totalMs)}
          </span>
        </div>

        {hasAudioError ? (
          <p role="alert" className="type-caption text-danger-ink">
            {player.errorMessage}
          </p>
        ) : null}
      </div>
    );
  };

  const renderUtilityButtons = () => (
    <div className="flex items-center gap-0.5 shrink-0">
      <Tooltip content={isPlayingThis ? 'Pause audio' : 'Play audio preview'}>
        <button
          type="button"
          onClick={() => onTogglePlay?.(recording)}
          disabled={isLoadingAudio}
          aria-label={isPlayingThis ? `Pause ${title}` : `Play ${title}`}
          className={[
            'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer disabled:opacity-60',
            isActiveAudio
              ? 'bg-accent-soft text-accent-hover'
              : 'text-ink-muted hover:text-accent hover:bg-sunken',
          ].join(' ')}
        >
          {isLoadingAudio ? (
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
          ) : isPlayingThis ? (
            <Pause size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Play size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </Tooltip>

      {status !== 'completed' ? (
        <Tooltip content="Open recording details">
          <Link
            to={`/recordings/${recording.id}`}
            aria-label={`Open ${title}`}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out"
          >
            <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </Tooltip>
      ) : null}

      <Tooltip content="Edit title">
        <button
          type="button"
          onClick={() => onRequestRename?.(recording)}
          aria-label={`Edit ${title}`}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Tooltip>

      <Tooltip content="Delete recording" align="end">
        <button
          type="button"
          onClick={() => onRequestDelete?.(recording)}
          aria-label={`Delete ${title}`}
          className="p-1.5 rounded-lg text-ink-muted hover:text-danger-ink hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );

  if (viewMode === 'list') {
    return (
      <Card
        as="article"
        variant="list"
        interactive
        className="group space-y-2.5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span
              className={[
                'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0',
                isTts
                  ? 'bg-sunken border-border text-ink-secondary'
                  : 'bg-accent-soft border-accent/20 text-accent-hover',
              ].join(' ')}
              aria-hidden="true"
            >
              <AudioLines size={16} strokeWidth={1.75} />
            </span>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Link
                  to={`/recordings/${recording.id}`}
                  className="type-card-title text-ink hover:text-accent transition-[color] duration-150 truncate max-w-full rounded"
                >
                  {title}
                </Link>
                {renderStatusPill()}
              </div>
              {renderMetadataLine()}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 shrink-0 pl-12 md:pl-0">
            <div className="type-caption tabular-nums flex items-center gap-1.5 whitespace-nowrap">
              <span className="type-mono text-ink-secondary">{durationLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{dateLabel}</span>
            </div>

            <div className="flex items-center gap-2">
              {renderPrimaryAction()}
              {renderUtilityButtons()}
            </div>
          </div>
        </div>

        {renderInlineScrubber()}
      </Card>
    );
  }

  return (
    <Card
      as="article"
      variant="standard"
      interactive
      className="group h-full !p-4 sm:!p-5 flex flex-col justify-between gap-3.5"
    >
      <div className="space-y-3">
        {/* Aligned header row: icon + wrapping title + status */}
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={[
              'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
              isTts
                ? 'bg-sunken border-border text-ink-secondary'
                : 'bg-accent-soft border-accent/20 text-accent-hover',
            ].join(' ')}
            aria-hidden="true"
          >
            <AudioLines size={16} strokeWidth={1.75} />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <Link
                to={`/recordings/${recording.id}`}
                className="type-card-title text-ink hover:text-accent transition-[color] duration-150 ease-in-out line-clamp-2 break-words min-w-0 rounded"
              >
                {title}
              </Link>
              <div className="pt-0.5 shrink-0">{renderStatusPill()}</div>
            </div>
          </div>
        </div>

        {/* Clean unified metadata section */}
        <div className="space-y-1">
          {renderMetadataLine()}
          <div className="type-caption tabular-nums flex items-center gap-1.5">
            <span className="type-mono text-ink-secondary">{durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{dateLabel}</span>
          </div>
        </div>

        {renderInlineScrubber()}
      </div>

      {/* Balanced footer actions */}
      <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2">
        {renderPrimaryAction()}
        {renderUtilityButtons()}
      </div>
    </Card>
  );
}
