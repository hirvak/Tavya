import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { HardDrive, Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import {
  formatDurationMs,
  formatFileSize,
  getFormatLabel,
} from '../../lib/audio';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const PREVIEW_SPEEDS = [1, 1.25, 1.5, 2];

const AudioPreviewCard = forwardRef(function AudioPreviewCard(
  { recording, isSaved = false },
  ref
) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [totalDurationMs, setTotalDurationMs] = useState(
    recording?.durationMs || 0
  );
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeMs(0);
    setTotalDurationMs(recording?.durationMs || 0);

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.playbackRate = playbackRate;
    }
  }, [recording, playbackRate]);

  const togglePlayback = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        audio.playbackRate = playbackRate;
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  }, [playbackRate]);

  useImperativeHandle(
    ref,
    () => ({
      togglePlayback,
    }),
    [togglePlayback]
  );

  if (!recording) return null;

  const seekBySeconds = (deltaSec) => {
    const audio = audioRef.current;
    if (!audio) return;

    const rawDuration = audio.duration;
    const maxSec =
      Number.isFinite(rawDuration) && rawDuration > 0
        ? rawDuration
        : totalDurationMs > 0
        ? totalDurationMs / 1000
        : null;

    let nextSec = Math.max(0, (audio.currentTime || 0) + deltaSec);
    if (maxSec !== null) {
      nextSec = Math.min(nextSec, maxSec);
    }

    audio.currentTime = nextSec;
    setCurrentTimeMs(Math.round(nextSec * 1000));
  };

  const handleSeek = (event) => {
    const audio = audioRef.current;
    const nextMs = Number(event.target.value);
    setCurrentTimeMs(nextMs);
    if (audio && Number.isFinite(nextMs)) {
      audio.currentTime = nextMs / 1000;
    }
  };

  const maxSliderMs = Math.max(totalDurationMs, 100);

  return (
    <section
      aria-label="Audio playback preview"
      className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4 animate-studio-fade"
    >
      <audio
        ref={audioRef}
        src={recording.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const audio = e.currentTarget;
          audio.playbackRate = playbackRate;
          const d = audio.duration;
          if (Number.isFinite(d) && d > 0) {
            setTotalDurationMs(Math.round(d * 1000));
          }
        }}
        onPlay={(e) => {
          e.currentTarget.playbackRate = playbackRate;
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => {
          setCurrentTimeMs(Math.round(e.currentTarget.currentTime * 1000));
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTimeMs(0);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-lg font-semibold text-ink">
          Recording preview
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="sage">{getFormatLabel(recording.mimeType)}</Badge>
          <Badge variant="neutral">
            {formatFileSize(recording.sizeBytes)}
          </Badge>
          <Badge variant="neutral">
            {formatDurationMs(totalDurationMs)}
          </Badge>
        </div>
      </div>

      <div className="bg-sunken/70 border border-border rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
          <Tooltip content={isPlaying ? 'Pause preview' : 'Play preview'} shortcut="Space">
            <Button
              variant="secondary"
              size="md"
              leftIcon={isPlaying ? Pause : Play}
              onClick={togglePlayback}
              aria-label={isPlaying ? 'Pause playback' : 'Play recording'}
              className="shrink-0 min-h-[44px] sm:min-h-0"
            >
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
          </Tooltip>

          <Tooltip content="Rewind 5 seconds">
            <button
              type="button"
              onClick={() => seekBySeconds(-5)}
              aria-label="Rewind preview 5 seconds"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-border bg-surface text-ink-secondary hover:text-ink hover:border-accent/40 transition-[color,border-color] duration-150 shrink-0 cursor-pointer"
            >
              <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Tooltip>

          <Tooltip content="Forward 5 seconds">
            <button
              type="button"
              onClick={() => seekBySeconds(5)}
              aria-label="Forward preview 5 seconds"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-border bg-surface text-ink-secondary hover:text-ink hover:border-accent/40 transition-[color,border-color] duration-150 shrink-0 cursor-pointer"
            >
              <RotateCw size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </Tooltip>

          <input
            type="range"
            min={0}
            max={maxSliderMs}
            value={Math.min(currentTimeMs, maxSliderMs)}
            onChange={handleSeek}
            aria-label="Playback position"
            className="flex-1 min-w-[120px] accent-accent cursor-pointer"
          />

          <span className="font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
            {formatDurationMs(currentTimeMs)} / {formatDurationMs(totalDurationMs)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
          <span className="text-[11px] text-ink-muted">Preview speed</span>
          <div
            role="group"
            aria-label="Preview playback speed"
            className="inline-flex items-center gap-1"
          >
            {PREVIEW_SPEEDS.map((speed) => {
              const isSelected = playbackRate === speed;
              return (
                <button
                  key={speed}
                  type="button"
                  onClick={() => setPlaybackRate(speed)}
                  aria-pressed={isSelected}
                  aria-label={`Set preview speed to ${speed}x`}
                  className={[
                    'px-2 py-0.5 rounded-full font-mono text-[11px] font-medium border transition-[background-color,color,border-color] duration-150 cursor-pointer',
                    isSelected
                      ? 'bg-accent text-white border-accent'
                      : 'bg-surface border-border text-ink-secondary hover:text-ink hover:border-accent/40',
                  ].join(' ')}
                >
                  {speed}x
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-ink-muted pt-1">
        <HardDrive
          size={15}
          strokeWidth={1.75}
          className="shrink-0 mt-0.5 text-sage"
          aria-hidden="true"
        />
        <span>
          {isSaved
            ? 'Saved to your Audio Library. Preview playback remains available here.'
            : 'Stored in browser memory until you save it to your Audio Library or download locally.'}
        </span>
      </p>
    </section>
  );
});

export default AudioPreviewCard;
