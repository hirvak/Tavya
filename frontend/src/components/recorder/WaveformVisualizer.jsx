import { AlertTriangle, Volume2 } from 'lucide-react';
import {
  MAX_RECORDING_SIZE_MB,
  formatDurationMs,
  formatFileSize,
} from '../../lib/audio';
import Badge from '../ui/Badge';

const WARNING_SIZE_BYTES = 45 * 1024 * 1024;

const STATUS_META = {
  idle: { label: 'Ready', badgeVariant: 'neutral' },
  requesting: { label: 'Connecting mic…', badgeVariant: 'warning' },
  recording: { label: 'Recording', badgeVariant: 'accent' },
  paused: { label: 'Paused', badgeVariant: 'warning' },
  stopping: { label: 'Finalizing…', badgeVariant: 'warning' },
  stopped: { label: 'Recorded', badgeVariant: 'sage' },
};

export default function WaveformVisualizer({
  status,
  durationMs,
  levels,
  estimatedSizeBytes = 0,
  hasAudioSignal = false,
}) {
  const meta = STATUS_META[status] || STATUS_META.idle;
  const isRecording = status === 'recording';
  const isPaused = status === 'paused';
  const showSizeInfo =
    estimatedSizeBytes > 0 &&
    (status === 'recording' ||
      status === 'paused' ||
      status === 'stopping' ||
      status === 'stopped');
  const isNearUploadLimit = estimatedSizeBytes >= WARNING_SIZE_BYTES;

  return (
    <div className="bg-sunken/80 border border-border rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-hidden="true"
            className={[
              'w-2.5 h-2.5 rounded-full shrink-0',
              isRecording
                ? 'bg-accent motion-safe:animate-pulse'
                : isPaused || status === 'requesting'
                ? 'bg-warning'
                : status === 'stopped'
                ? 'bg-sage'
                : 'bg-ink-muted/60',
            ].join(' ')}
          />
          <Badge variant={meta.badgeVariant}>{meta.label}</Badge>

          {isRecording ? (
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <Volume2
                size={13}
                strokeWidth={1.75}
                className={hasAudioSignal ? 'text-sage' : 'text-ink-muted'}
                aria-hidden="true"
              />
              <span>{hasAudioSignal ? 'Voice detected' : 'Listening…'}</span>
            </span>
          ) : null}
        </div>

        <p
          aria-label="Recording duration"
          className="font-mono text-2xl sm:text-[32px] font-medium text-ink tabular-nums tracking-tight leading-none"
        >
          {formatDurationMs(durationMs)}
        </p>
      </div>

      {/* Waveform bars */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 border-t border-dashed border-border/70"
        />
        <div
          aria-hidden="true"
          className="relative h-28 flex items-center justify-between gap-1 sm:gap-1.5 px-1"
        >
          {levels.map((level, index) => {
            const heightPct = Math.round(
              Math.max(12, Math.min(100, level * 100))
            );
            return (
              <span
                key={index}
                style={{ height: `${heightPct}%` }}
                className={[
                  'flex-1 max-w-2 rounded-full transition-[height,background-color] duration-100 motion-reduce:transition-none',
                  isRecording
                    ? 'bg-accent'
                    : isPaused
                    ? 'bg-ink-muted'
                    : status === 'stopped'
                    ? 'bg-sage'
                    : 'bg-border',
                ].join(' ')}
              />
            );
          })}
        </div>
      </div>

      {showSizeInfo ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60 text-xs">
          <span
            className={[
              'font-mono tabular-nums',
              isNearUploadLimit ? 'text-warning font-medium' : 'text-ink-muted',
            ].join(' ')}
          >
            Captured {formatFileSize(estimatedSizeBytes)} / {MAX_RECORDING_SIZE_MB}{' '}
            MB upload limit
          </span>

          {isNearUploadLimit ? (
            <span className="inline-flex items-center gap-1 text-warning">
              <AlertTriangle size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>
                Approaching upload cap — download locally for longer sessions.
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
