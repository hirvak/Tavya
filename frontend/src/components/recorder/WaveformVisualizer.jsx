import { AlertTriangle, Volume2 } from 'lucide-react';
import {
  MAX_RECORDING_SIZE_MB,
  formatDurationMs,
  formatFileSize,
} from '../../lib/audio';

const WARNING_SIZE_BYTES = 45 * 1024 * 1024;

const STATUS_META = {
  idle: {
    label: 'Ready',
    pillClass: 'bg-studio-pill text-studio-pill-ink border-studio-pill-border',
    dotClass: 'bg-mint',
  },
  requesting: {
    label: 'Connecting mic…',
    pillClass: 'bg-warning-soft text-warning-ink border-warning/40',
    dotClass: 'bg-warning',
  },
  recording: {
    label: 'Recording',
    pillClass: 'bg-mint text-[#072622] border-mint font-semibold',
    dotClass: 'bg-[#072622] motion-safe:animate-pulse',
  },
  paused: {
    label: 'Paused',
    pillClass: 'bg-warning-soft text-warning-ink border-warning/40',
    dotClass: 'bg-warning',
  },
  stopping: {
    label: 'Finalizing…',
    pillClass: 'bg-studio-pill text-studio-pill-ink border-studio-pill-border',
    dotClass: 'bg-accent motion-safe:animate-pulse',
  },
  stopped: {
    label: 'Captured',
    pillClass: 'bg-studio-pill text-studio-pill-ink border-studio-pill-border',
    dotClass: 'bg-accent',
  },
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
    <div className="bg-studio-inner border border-studio-border rounded-[16px] p-5 sm:p-6 space-y-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={[
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border type-pill',
              meta.pillClass,
            ].join(' ')}
          >
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
            />
            <span>{meta.label}</span>
          </span>

          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-studio-muted">
              <Volume2
                size={14}
                strokeWidth={1.85}
                className={hasAudioSignal ? 'text-accent' : 'text-studio-muted'}
                aria-hidden="true"
              />
              <span className={hasAudioSignal ? 'text-studio-ink font-medium' : ''}>
                {hasAudioSignal ? 'Voice detected' : 'Listening…'}
              </span>
            </span>
          ) : null}
        </div>

        <p
          aria-label="Recording duration"
          className="type-mono-hero text-studio-ink leading-none"
        >
          {formatDurationMs(durationMs)}
        </p>
      </div>

      {/* Live studio waveform bars */}
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2 border-t border-dashed border-studio-border"
        />
        <div
          aria-hidden="true"
          className="relative h-28 sm:h-32 flex items-center justify-between gap-1 sm:gap-1.5 px-1"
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
                    ? level > 0.55
                      ? 'bg-mint'
                      : 'bg-studio-bar'
                    : isPaused
                    ? 'bg-studio-muted/50'
                    : status === 'stopped'
                    ? 'bg-studio-bar/75'
                    : 'bg-studio-bar-idle',
                ].join(' ')}
              />
            );
          })}
        </div>
      </div>

      {showSizeInfo ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-studio-border type-caption">
          <span className="type-mono text-studio-muted">
            Captured {formatFileSize(estimatedSizeBytes)} / {MAX_RECORDING_SIZE_MB}{' '}
            MB upload limit
          </span>

          {isNearUploadLimit ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft border border-warning/45 px-2.5 py-0.5 text-warning-ink font-medium">
              <AlertTriangle size={13} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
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
