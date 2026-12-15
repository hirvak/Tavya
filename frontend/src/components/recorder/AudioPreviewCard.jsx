import { useEffect, useRef, useState } from 'react';
import { HardDrive, Pause, Play } from 'lucide-react';
import {
  formatDurationMs,
  formatFileSize,
  getFormatLabel,
} from '../../lib/audio';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

export default function AudioPreviewCard({ recording, isSaved = false }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [totalDurationMs, setTotalDurationMs] = useState(
    recording?.durationMs || 0
  );

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeMs(0);
    setTotalDurationMs(recording?.durationMs || 0);

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [recording]);

  if (!recording) return null;

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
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
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setTotalDurationMs(Math.round(d * 1000));
          }
        }}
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

      <div className="bg-sunken/70 border border-border rounded-xl p-3 flex flex-wrap sm:flex-nowrap items-center gap-3">
        <Button
          variant="secondary"
          size="md"
          leftIcon={isPlaying ? Pause : Play}
          onClick={togglePlayback}
          aria-label={isPlaying ? 'Pause playback' : 'Play recording'}
          className="shrink-0"
        >
          {isPlaying ? 'Pause' : 'Play'}
        </Button>

        <input
          type="range"
          min={0}
          max={maxSliderMs}
          value={Math.min(currentTimeMs, maxSliderMs)}
          onChange={handleSeek}
          aria-label="Playback position"
          className="flex-1 min-w-[140px] accent-accent cursor-pointer"
        />

        <span className="font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
          {formatDurationMs(currentTimeMs)} / {formatDurationMs(totalDurationMs)}
        </span>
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
}
