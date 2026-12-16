import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Languages,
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
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const TRANSCRIPTION_STATUS_META = {
  pending: { label: 'Pending', variant: 'warning' },
  processing: { label: 'Transcribing', variant: 'accent' },
  completed: { label: 'Ready', variant: 'sage' },
  failed: { label: 'Failed', variant: 'danger' },
};

function getTranscriptionBadgeMeta(status) {
  if (!status) {
    return { label: 'Not transcribed', variant: 'neutral' };
  }
  return (
    TRANSCRIPTION_STATUS_META[status] || {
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
  const durationLabel = formatDurationMs(
    Math.round((recording.duration || 0) * 1000)
  );
  const sourceMeta = getRecordingSourceMeta(recording.source);
  const statusMeta = getTranscriptionBadgeMeta(recording.transcription_status);
  const isTts = recording.source === 'tts';

  const status = recording.transcription_status;
  const languageLabel = recording.transcription_language
    ? formatTranscriptLanguageLabel(recording.transcription_language)
    : null;
  const preview =
    typeof recording.transcript_preview === 'string' &&
    recording.transcript_preview.trim()
      ? recording.transcript_preview.trim()
      : '';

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
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-accent-soft text-accent-hover border border-accent/25 hover:bg-accent/15 text-xs font-medium transition-[color,background-color] duration-150"
        >
          <span>Continue</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded"
      >
        <span>Open</span>
        <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    );
  };

  const renderInlineScrubber = () => {
    if (!isActiveAudio) return null;

    return (
      <div className="rounded-xl bg-sunken/75 border border-border px-3 py-2.5 space-y-1.5 animate-studio-fade">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onTogglePlay?.(recording)}
            disabled={isLoadingAudio}
            aria-label={isPlayingThis ? 'Pause audio' : 'Play audio'}
            className="w-7 h-7 rounded-lg bg-surface border border-border text-ink hover:text-accent flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isLoadingAudio ? (
              <Loader2 size={14} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
            ) : isPlayingThis ? (
              <Pause size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Play size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={totalMs}
            value={Math.min(currentMs, totalMs)}
            disabled={isLoadingAudio}
            onChange={(e) => onSeek?.(recording.id, Number(e.target.value))}
            aria-label={`Seek playback for ${recording.title}`}
            className="flex-1 min-w-0 accent-accent cursor-pointer disabled:cursor-not-allowed"
          />

          <span className="font-mono text-[11px] tabular-nums text-ink-secondary whitespace-nowrap">
            {formatDurationMs(currentMs)} / {formatDurationMs(totalMs)}
          </span>
        </div>

        {hasAudioError ? (
          <p role="alert" className="text-xs text-danger">
            {player.errorMessage}
          </p>
        ) : null}
      </div>
    );
  };

  const renderUtilityButtons = () => (
    <div className="flex items-center gap-1 shrink-0">
      <Tooltip content={isPlayingThis ? 'Pause audio' : 'Play audio preview'}>
        <button
          type="button"
          onClick={() => onTogglePlay?.(recording)}
          disabled={isLoadingAudio}
          aria-label={
            isPlayingThis
              ? `Pause ${recording.title}`
              : `Play ${recording.title}`
          }
          className={[
            'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer disabled:opacity-60',
            isActiveAudio
              ? 'bg-accent-soft text-accent-hover'
              : 'text-ink-muted hover:text-accent hover:bg-sunken',
          ].join(' ')}
        >
          {isLoadingAudio ? (
            <Loader2 size={17} strokeWidth={1.75} className="animate-spin" aria-hidden="true" />
          ) : isPlayingThis ? (
            <Pause size={17} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Play size={17} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </Tooltip>

      {status !== 'completed' ? (
        <Tooltip content="Open recording & settings">
          <Link
            to={`/recordings/${recording.id}`}
            aria-label={`Open ${recording.title}`}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out"
          >
            <ArrowUpRight size={17} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </Tooltip>
      ) : null}

      <Tooltip content="Rename recording">
        <button
          type="button"
          onClick={() => onRequestRename?.(recording)}
          aria-label={`Rename ${recording.title}`}
          className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <Pencil size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Tooltip>

      <Tooltip content="Delete recording">
        <button
          type="button"
          onClick={() => onRequestDelete?.(recording)}
          aria-label={`Delete ${recording.title}`}
          className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );

  if (viewMode === 'list') {
    return (
      <article className="group bg-surface border border-border hover:border-ink-muted/75 rounded-2xl p-4 sm:px-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] space-y-3 transition-[border-color,box-shadow] duration-150 ease-in-out">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span
              className={[
                'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                isTts
                  ? 'bg-accent-soft border-accent/25 text-accent'
                  : 'bg-sage-soft border-sage-border text-sage',
              ].join(' ')}
              aria-hidden="true"
            >
              <AudioLines size={16} strokeWidth={1.75} />
            </span>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/recordings/${recording.id}`}
                  className="font-serif text-lg font-semibold text-ink hover:text-accent transition-[color] duration-150 truncate max-w-full rounded"
                >
                  {recording.title}
                </Link>
                <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                <Badge variant={sourceMeta.variant}>{sourceMeta.label}</Badge>
                {languageLabel ? (
                  <Badge variant="neutral">
                    <Languages size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>{languageLabel}</span>
                  </Badge>
                ) : null}
                {recording.enable_diarization ? (
                  <Badge variant="neutral">
                    <Users size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Speakers</span>
                  </Badge>
                ) : null}
              </div>

              {preview ? (
                <p className="text-sm text-ink-secondary line-clamp-1">
                  {preview}
                </p>
              ) : null}

              <div className="flex items-center gap-2.5 text-xs text-ink-muted">
                <span className="font-mono tabular-nums">{durationLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{formatNoteDate(recording.created_at)}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 shrink-0 pl-12 md:pl-0">
            {renderPrimaryAction()}
            {renderUtilityButtons()}
          </div>
        </div>

        {renderInlineScrubber()}
      </article>
    );
  }

  return (
    <article className="group bg-surface border border-border hover:border-ink-muted/75 rounded-2xl p-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-150 ease-in-out">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={[
                'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                isTts
                  ? 'bg-accent-soft border-accent/25 text-accent'
                  : 'bg-sage-soft border-sage-border text-sage',
              ].join(' ')}
              aria-hidden="true"
            >
              <AudioLines size={16} strokeWidth={1.75} />
            </span>
            <Link
              to={`/recordings/${recording.id}`}
              className="font-serif text-lg font-semibold text-ink hover:text-accent transition-[color] duration-150 ease-in-out line-clamp-2 leading-snug rounded"
            >
              {recording.title}
            </Link>
          </div>
          <Badge variant={statusMeta.variant} className="shrink-0">
            {status === 'processing' ? (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse"
              />
            ) : null}
            <span>{statusMeta.label}</span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pl-12">
          <Badge variant={sourceMeta.variant}>{sourceMeta.label}</Badge>
          {languageLabel ? (
            <Badge variant="neutral">
              <Languages size={11} strokeWidth={1.75} aria-hidden="true" />
              <span>{languageLabel}</span>
            </Badge>
          ) : null}
          {recording.enable_diarization ? (
            <Badge variant="neutral">
              <Users size={11} strokeWidth={1.75} aria-hidden="true" />
              <span>Speakers</span>
            </Badge>
          ) : null}
        </div>

        {preview ? (
          <p className="text-sm text-ink-secondary line-clamp-2 leading-relaxed pl-12">
            {preview}
          </p>
        ) : null}

        <div className="flex items-center gap-2.5 text-xs text-ink-muted pl-12">
          <span className="font-mono tabular-nums px-2 py-0.5 rounded-md bg-sunken border border-border text-ink-secondary">
            {durationLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatNoteDate(recording.created_at)}</span>
        </div>

        {renderInlineScrubber()}
      </div>

      <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2">
        {renderPrimaryAction()}
        {renderUtilityButtons()}
      </div>
    </article>
  );
}
