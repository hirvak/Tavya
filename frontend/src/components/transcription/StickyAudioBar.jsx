import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { formatDurationMs } from '../../lib/audio';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const DEFAULT_SPEED_OPTIONS = [1, 1.25, 1.5, 2];

export default function StickyAudioBar({
  recordingTitle = '',
  isPlaying = false,
  currentTimeMs = 0,
  totalDurationMs = 0,
  maxSliderMs = 100,
  playbackRate = 1,
  speedOptions = DEFAULT_SPEED_OPTIONS,
  onTogglePlayback,
  onSeek,
  onSeekBySeconds,
  onSelectPlaybackRate,
}) {
  const handleCycleSpeed = () => {
    const idx = speedOptions.indexOf(playbackRate);
    const nextSpeed =
      idx >= 0 ? speedOptions[(idx + 1) % speedOptions.length] : speedOptions[0];
    onSelectPlaybackRate?.(nextSpeed);
  };

  const progressPct =
    maxSliderMs > 0
      ? Math.min(100, Math.max(0, (currentTimeMs / maxSliderMs) * 100))
      : 0;

  return (
    <div
      role="region"
      aria-label="Sticky audio player"
      className="studio-surface fixed bottom-[calc(56px+env(safe-area-inset-bottom)+0.5rem)] lg:bottom-4 inset-x-3 sm:inset-x-6 lg:left-1/2 lg:right-auto lg:-translate-x-1/2 lg:w-[min(48rem,calc(100%-20rem))] z-30 bg-studio/95 backdrop-blur-md border border-studio-border text-studio-ink rounded-[18px] px-4 py-3 shadow-[var(--shadow-overlay)] space-y-2.5 transition-opacity duration-150 ease-out"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Tooltip
          content={isPlaying ? 'Pause' : 'Play'}
          shortcut="Space"
          side="top"
          align="start"
        >
          <button
            type="button"
            onClick={onTogglePlayback}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex items-center justify-center gap-1.5 min-h-9 py-1.5 px-3.5 rounded-full bg-accent text-on-accent hover:bg-accent-hover type-button-sm transition-[background-color,transform] duration-150 shrink-0 cursor-pointer active:scale-[0.98]"
          >
            {isPlaying ? (
              <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Play size={14} strokeWidth={2.2} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isPlaying ? 'Pause' : 'Play'}
            </span>
          </button>
        </Tooltip>

        <Tooltip content="Rewind 5 seconds" shortcut="J" side="top">
          <button
            type="button"
            onClick={() => onSeekBySeconds?.(-5)}
            aria-label="Rewind 5 seconds"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-studio-border bg-surface/85 text-studio-ink hover:bg-studio-hover transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
          >
            <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </Tooltip>

        <Tooltip content="Forward 5 seconds" shortcut="K" side="top">
          <button
            type="button"
            onClick={() => onSeekBySeconds?.(5)}
            aria-label="Forward 5 seconds"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-studio-border bg-surface/85 text-studio-ink hover:bg-studio-hover transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
          >
            <RotateCw size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </Tooltip>

        <div className="min-w-0 flex-1">
          {recordingTitle ? (
            <p className="type-label text-studio-ink truncate">
              {recordingTitle}
            </p>
          ) : null}
          <p className="type-mono text-studio-muted">
            <span className="text-accent">
              {formatDurationMs(currentTimeMs)}
            </span>{' '}
            / {formatDurationMs(totalDurationMs)}
          </p>
        </div>

        <Tooltip content="Change playback speed" side="top" align="end">
          <button
            type="button"
            onClick={handleCycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className="px-2.5 py-1 rounded-full border border-studio-border bg-surface/85 text-studio-ink type-pill tabular-nums hover:border-accent/45 hover:text-accent transition-[color,border-color] duration-150 shrink-0 cursor-pointer"
          >
            {playbackRate}x
          </button>
        </Tooltip>
      </div>

      <div className="relative flex items-center h-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full bg-surface/80 border border-studio-border/60 overflow-hidden"
        >
          <div
            className="h-full bg-studio-bar transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={maxSliderMs}
          value={Math.min(currentTimeMs, maxSliderMs)}
          onChange={onSeek}
          aria-label="Sticky audio playback position"
          className="relative w-full h-4 opacity-90 accent-accent cursor-pointer block bg-transparent"
        />
      </div>
    </div>
  );
}
