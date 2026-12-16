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

  return (
    <div
      role="region"
      aria-label="Sticky audio player"
      className="lg:hidden fixed top-[4.25rem] inset-x-3 sm:inset-x-6 z-30 max-w-2xl mx-auto bg-surface/95 backdrop-blur-md border border-border rounded-2xl px-3.5 py-2.5 shadow-[var(--shadow-card)] space-y-2 transition-opacity duration-150 ease-out"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Tooltip content={isPlaying ? 'Pause' : 'Play'} shortcut="Space" side="bottom" align="start">
          <Button
            variant="primary"
            size="sm"
            leftIcon={isPlaying ? Pause : Play}
            onClick={onTogglePlayback}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="shrink-0"
          >
            <span className="sr-only sm:not-sr-only">
              {isPlaying ? 'Pause' : 'Play'}
            </span>
          </Button>
        </Tooltip>

        <Tooltip content="Rewind 5 seconds" shortcut="J" side="bottom">
          <button
            type="button"
            onClick={() => onSeekBySeconds?.(-5)}
            aria-label="Rewind 5 seconds"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-sunken/70 text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
          >
            <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </Tooltip>

        <Tooltip content="Forward 5 seconds" shortcut="K" side="bottom">
          <button
            type="button"
            onClick={() => onSeekBySeconds?.(5)}
            aria-label="Forward 5 seconds"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-sunken/70 text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
          >
            <RotateCw size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </Tooltip>

        <div className="min-w-0 flex-1">
          {recordingTitle ? (
            <p className="text-xs font-medium text-ink truncate">
              {recordingTitle}
            </p>
          ) : null}
          <p className="font-mono text-[11px] text-ink-muted tabular-nums">
            {formatDurationMs(currentTimeMs)} / {formatDurationMs(totalDurationMs)}
          </p>
        </div>

        <Tooltip content="Change playback speed" side="bottom" align="end">
          <button
            type="button"
            onClick={handleCycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className="px-2.5 py-1 rounded-full border border-border bg-sunken text-ink font-mono text-xs font-medium hover:border-accent/45 hover:text-accent-hover transition-[color,border-color] duration-150 shrink-0 cursor-pointer"
          >
            {playbackRate}x
          </button>
        </Tooltip>
      </div>

      <input
        type="range"
        min={0}
        max={maxSliderMs}
        value={Math.min(currentTimeMs, maxSliderMs)}
        onChange={onSeek}
        aria-label="Sticky audio playback position"
        className="w-full h-1.5 accent-accent cursor-pointer block"
      />
    </div>
  );
}
