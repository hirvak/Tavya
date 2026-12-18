import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  FileQuestion,
  Headphones,
  Loader2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  deleteRecording,
  fetchRecordingAudioBlob,
  fetchRecordings,
  renameRecording,
} from '../api/recordings';
import StickyAudioBar from '../components/transcription/StickyAudioBar';
import TranscriptionPanel from '../components/transcription/TranscriptionPanel';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Skeleton from '../components/ui/Skeleton';
import Tooltip from '../components/ui/Tooltip';
import { useToast } from '../components/ui/Toast';
import { useTranscription } from '../hooks/useTranscription';
import { formatDurationMs, getRecordingSourceMeta } from '../lib/audio';
import { formatDetailedDate } from '../lib/formatDate';

const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2];
const SEEK_STEP_SECONDS = 5;

function findActiveSegmentId(segments, currentTimeSec, fallbackSegmentId = null) {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;

  if (fallbackSegmentId !== null) {
    const preferred = segments.find((segment) => segment.id === fallbackSegmentId);
    if (
      preferred &&
      currentTimeSec >= preferred.start_sec &&
      currentTimeSec <= preferred.end_sec
    ) {
      return preferred.id;
    }
  }

  for (const segment of segments) {
    if (
      currentTimeSec >= segment.start_sec &&
      currentTimeSec < segment.end_sec
    ) {
      return segment.id;
    }
  }

  for (const segment of segments) {
    if (
      currentTimeSec >= segment.start_sec &&
      currentTimeSec <= segment.end_sec
    ) {
      return segment.id;
    }
  }

  if (
    fallbackSegmentId !== null &&
    segments.some((segment) => segment.id === fallbackSegmentId)
  ) {
    return fallbackSegmentId;
  }

  return null;
}

export default function RecordingDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const suggestedLanguage =
    typeof location.state?.suggestedLanguage === 'string'
      ? location.state.suggestedLanguage
      : '';

  const numericId = Number(id);

  const targetTimeRaw = searchParams.get('t');
  const parsedTargetTimeSec =
    targetTimeRaw !== null &&
    targetTimeRaw !== '' &&
    Number.isFinite(Number(targetTimeRaw)) &&
    Number(targetTimeRaw) >= 0
      ? Number(targetTimeRaw)
      : null;

  const targetSegmentRaw = searchParams.get('segment');
  const parsedTargetSegmentId =
    targetSegmentRaw !== null &&
    Number.isInteger(Number(targetSegmentRaw)) &&
    Number(targetSegmentRaw) > 0
      ? Number(targetSegmentRaw)
      : null;

  const [recording, setRecording] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  // Authenticated audio playback state
  const audioRef = useRef(null);
  const playerCardRef = useRef(null);
  const audioObjectUrlRef = useRef(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [totalDurationMs, setTotalDurationMs] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isPlayerVisible, setIsPlayerVisible] = useState(true);

  // Active segment synchronization (updated only when segment ID actually changes)
  const [activeSegmentId, setActiveSegmentId] = useState(null);
  const activeSegmentIdRef = useRef(null);
  const pendingSeekRef = useRef(null);

  // Rename & delete modals
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const transcriptionState = useTranscription(recording?.id ?? null);
  const segmentsRef = useRef([]);
  segmentsRef.current = transcriptionState.transcription?.segments || [];

  const updateActiveSegment = useCallback((nextId) => {
    if (activeSegmentIdRef.current !== nextId) {
      activeSegmentIdRef.current = nextId;
      setActiveSegmentId(nextId);
    }
  }, []);

  const revokeAudioUrl = useCallback(() => {
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
  }, []);

  const loadRecording = useCallback(
    async (signal) => {
      if (!Number.isInteger(numericId) || numericId <= 0) {
        setLoading(false);
        setNotFound(true);
        return;
      }

      setLoading(true);
      setNotFound(false);
      setError('');

      try {
        const list = await fetchRecordings({ signal });
        if (signal?.aborted) return;

        const match = list.find((item) => item.id === numericId);
        if (!match) {
          setNotFound(true);
          setRecording(null);
        } else {
          setRecording(match);
          setTotalDurationMs(Math.round((match.duration || 0) * 1000));
        }
      } catch (err) {
        if (signal?.aborted) return;
        if (err?.response?.status === 401) return;

        if (!err?.response) {
          setError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setError(
            typeof detail === 'string'
              ? detail
              : 'Unable to load recording details.'
          );
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [numericId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadRecording(controller.signal);
    return () => controller.abort();
  }, [loadRecording]);

  const applySeekOnAudio = useCallback(
    async (audio, timeSec, fallbackSegmentId = null) => {
      if (!audio || !Number.isFinite(timeSec)) return;

      const d = audio.duration;
      const clampedSec =
        Number.isFinite(d) && d > 0
          ? Math.min(Math.max(0, timeSec), d)
          : Math.max(0, timeSec);

      audio.currentTime = clampedSec;
      setCurrentTimeMs(Math.round(clampedSec * 1000));
      updateActiveSegment(
        findActiveSegmentId(segmentsRef.current, clampedSec, fallbackSegmentId)
      );

      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [updateActiveSegment]
  );

  // Fetch authenticated audio blob when recording changes
  useEffect(() => {
    revokeAudioUrl();
    setAudioUrl('');
    setAudioError('');
    setIsPlaying(false);
    setCurrentTimeMs(0);
    updateActiveSegment(null);

    if (!recording?.id) return undefined;

    const controller = new AbortController();
    setAudioLoading(true);

    fetchRecordingAudioBlob(recording.id, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        audioObjectUrlRef.current = url;
        setAudioUrl(url);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err?.response?.status === 401) return;
        setAudioError('Unable to load audio stream for playback.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setAudioLoading(false);
        }
      });

    return () => {
      controller.abort();
      revokeAudioUrl();
    };
  }, [recording?.id, revokeAudioUrl, updateActiveSegment]);

  // Track initial or updated deep-link timestamp seek (?t=...&segment=...)
  useEffect(() => {
    if (!recording?.id || parsedTargetTimeSec === null) {
      pendingSeekRef.current = null;
      return;
    }

    pendingSeekRef.current = {
      timeSec: parsedTargetTimeSec,
      segmentId: parsedTargetSegmentId,
      appliedAudio: false,
    };

    setCurrentTimeMs(Math.round(parsedTargetTimeSec * 1000));
    const matched = findActiveSegmentId(
      segmentsRef.current,
      parsedTargetTimeSec,
      parsedTargetSegmentId
    );
    if (matched !== null) {
      updateActiveSegment(matched);
    }

    const audio = audioRef.current;
    if (audio && audioUrl && audio.readyState >= 1) {
      pendingSeekRef.current.appliedAudio = true;
      applySeekOnAudio(audio, parsedTargetTimeSec, parsedTargetSegmentId);
    }
  }, [
    recording?.id,
    audioUrl,
    parsedTargetTimeSec,
    parsedTargetSegmentId,
    applySeekOnAudio,
    updateActiveSegment,
  ]);

  // Keep active segment synced when transcription segments finish loading
  useEffect(() => {
    const segments = transcriptionState.transcription?.segments;
    if (!Array.isArray(segments) || segments.length === 0) return;

    const audio = audioRef.current;
    const referenceSec =
      audio && audio.readyState >= 1
        ? audio.currentTime
        : parsedTargetTimeSec;

    if (referenceSec === null || !Number.isFinite(referenceSec)) return;

    const matched = findActiveSegmentId(
      segments,
      referenceSec,
      pendingSeekRef.current ? pendingSeekRef.current.segmentId : null
    );
    if (matched !== null) {
      updateActiveSegment(matched);
    }
  }, [
    transcriptionState.transcription?.segments,
    parsedTargetTimeSec,
    updateActiveSegment,
  ]);

  const togglePlayback = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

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
  }, [audioUrl, playbackRate]);

  const seekBySeconds = useCallback(
    (deltaSec) => {
      pendingSeekRef.current = null;
      const audio = audioRef.current;
      if (!audio || !audioUrl || !Number.isFinite(deltaSec)) return;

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
      updateActiveSegment(findActiveSegmentId(segmentsRef.current, nextSec));
    },
    [audioUrl, totalDurationMs, updateActiveSegment]
  );

  // Persist playback rate across rate changes, new audio sources, and recording switches
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
    }
  }, [playbackRate, audioUrl, recording?.id]);

  // Show mobile sticky mini-player when the primary player card scrolls out of view
  useEffect(() => {
    const el = playerCardRef.current;
    if (!el || !audioUrl || typeof IntersectionObserver === 'undefined') {
      setIsPlayerVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsPlayerVisible(entry.isIntersecting);
        }
      },
      {
        rootMargin: '-64px 0px 0px 0px',
        threshold: 0,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [audioUrl]);

  // Safe global playback keyboard shortcuts: Space (play/pause), J (-5s), K (+5s)
  useEffect(() => {
    if (!audioUrl) return undefined;

    const handleKeyDown = (event) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }

      if (
        renameOpen ||
        deleteOpen ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof Element &&
        (target.isContentEditable ||
          target.closest(
            'button, a, input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="button"], [role="dialog"]'
          ))
      ) {
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        if (event.repeat) return;
        event.preventDefault();
        togglePlayback();
      } else if (event.key === 'j' || event.key === 'J') {
        event.preventDefault();
        seekBySeconds(-SEEK_STEP_SECONDS);
      } else if (event.key === 'k' || keyMatchesK(event.key)) {
        event.preventDefault();
        seekBySeconds(SEEK_STEP_SECONDS);
      }
    };

    function keyMatchesK(key) {
      return key === 'k' || key === 'K';
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [audioUrl, renameOpen, deleteOpen, togglePlayback, seekBySeconds]);

  const handleSeek = (event) => {
    pendingSeekRef.current = null;
    const audio = audioRef.current;
    const nextMs = Number(event.target.value);
    setCurrentTimeMs(nextMs);
    if (audio && Number.isFinite(nextMs)) {
      const nextSec = nextMs / 1000;
      audio.currentTime = nextSec;
      updateActiveSegment(findActiveSegmentId(segmentsRef.current, nextSec));
    }
  };

  const handleSeekToTime = useCallback(
    async (startSec) => {
      pendingSeekRef.current = null;
      const audio = audioRef.current;
      if (!audio || !audioUrl || !Number.isFinite(startSec)) return;
      audio.playbackRate = playbackRate;
      await applySeekOnAudio(audio, Math.max(0, startSec), null);
    },
    [audioUrl, playbackRate, applySeekOnAudio]
  );

  const handleTimeUpdate = (event) => {
    const currentSec = event.currentTarget.currentTime;
    setCurrentTimeMs(Math.round(currentSec * 1000));
    updateActiveSegment(findActiveSegmentId(segmentsRef.current, currentSec));
  };

  const openRenameModal = () => {
    if (!recording) return;
    setRenameValue(recording.title || '');
    setRenameError('');
    setRenameOpen(true);
  };

  const handleConfirmRename = async (event) => {
    event.preventDefault();
    if (!recording || isRenaming) return;

    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError('Title cannot be empty.');
      return;
    }
    if (trimmed.length > 255) {
      setRenameError('Title must be 255 characters or less.');
      return;
    }

    setIsRenaming(true);
    setRenameError('');
    try {
      const updated = await renameRecording(recording.id, trimmed);
      setRecording(updated);
      setRenameOpen(false);
      showToast({
        title: 'Recording renamed',
        message: `Updated title to '${updated.title}'.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = !err?.response
        ? "Can't reach the server, try again."
        : typeof err.response.data?.detail === 'string'
        ? err.response.data.detail
        : 'Could not rename recording.';
      setRenameError(message);
    } finally {
      setIsRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!recording || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteRecording(recording.id);
      showToast({
        title: 'Recording deleted',
        message: `'${recording.title}' was permanently removed.`,
        variant: 'success',
      });
      navigate('/library', { replace: true });
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Could not delete recording',
        message: !err?.response
          ? "Can't reach the server, try again."
          : 'Please try again.',
        variant: 'error',
      });
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div
        className="space-y-6"
        aria-busy="true"
        aria-label="Loading recording"
      >
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-40" />
          <div className="flex gap-2">
            <Skeleton className="h-10 w-24" />
            <Skeleton className="h-10 w-24" />
          </div>
        </div>
        <Skeleton className="h-36 w-full rounded-[20px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-surface border border-border rounded-[16px] p-6 space-y-4">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-32 w-full" />
          </div>
          <div className="lg:col-span-5 bg-surface border border-border rounded-[16px] p-6 space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-3xl mx-auto py-8">
        <EmptyState
          icon={FileQuestion}
          title="Recording not found"
          description="This recording doesn't exist or you don't have access to it."
          action={
            <Link to="/library">
              <Button variant="primary" leftIcon={ArrowLeft}>
                Back to Audio Library
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <Link
          to="/library"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to Audio Library</span>
        </Link>

        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-2xl p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger-ink shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">
                Could not load recording
              </h2>
              <p className="text-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            onClick={() => loadRecording()}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const maxSliderMs = Math.max(totalDurationMs, 100);
  const progressPct =
    maxSliderMs > 0
      ? Math.min(100, Math.max(0, (currentTimeMs / maxSliderMs) * 100))
      : 0;
  const sourceMeta = getRecordingSourceMeta(recording.source);

  return (
    <div className={`space-y-6 ${audioUrl && !isPlayerVisible ? 'pb-28 lg:pb-24' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/library"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to Audio Library</span>
        </Link>

        <div className="flex items-center gap-2">
          <Button variant="secondary" leftIcon={Pencil} onClick={openRenameModal}>
            Rename
          </Button>
          <Button
            variant="danger"
            leftIcon={Trash2}
            onClick={() => setDeleteOpen(true)}
          >
            Delete
          </Button>
        </div>
      </div>

      {audioUrl && !isPlayerVisible ? (
        <StickyAudioBar
          recordingTitle={recording.title}
          isPlaying={isPlaying}
          currentTimeMs={currentTimeMs}
          totalDurationMs={totalDurationMs}
          maxSliderMs={maxSliderMs}
          playbackRate={playbackRate}
          speedOptions={PLAYBACK_SPEEDS}
          onTogglePlayback={togglePlayback}
          onSeek={handleSeek}
          onSeekBySeconds={seekBySeconds}
          onSelectPlaybackRate={setPlaybackRate}
        />
      ) : null}

      {/* Header metadata + Dark Teal Studio Audio Player */}
      <section ref={playerCardRef} aria-label="Recording header and audio player" className="space-y-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={sourceMeta.variant} dot>
              {sourceMeta.label}
            </Badge>
            <span className="inline-flex items-center gap-1.5 type-mono text-ink-muted">
              <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
              {formatDurationMs(totalDurationMs)}
            </span>
            <span aria-hidden="true" className="text-border-strong">
              ·
            </span>
            <span className="type-caption text-ink-secondary tabular-nums">
              Created {formatDetailedDate(recording.created_at)}
            </span>
          </div>

          <h1 className="type-page-title text-ink break-words">
            {recording.title}
          </h1>
        </div>

        <Card variant="feature" padding="md" className="space-y-4">
          {audioLoading ? (
            <div
              className="flex items-center gap-2.5 py-2 text-sm text-studio-muted"
              aria-busy="true"
            >
              <Loader2
                size={18}
                strokeWidth={1.75}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <span>Loading authenticated audio stream…</span>
            </div>
          ) : audioError ? (
            <p
              className="bg-danger/10 border border-danger/35 rounded-xl p-3.5 text-sm text-danger-ink"
              role="alert"
            >
              {audioError}
            </p>
          ) : audioUrl ? (
            <>
              <audio
                ref={audioRef}
                src={audioUrl}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const audio = e.currentTarget;
                  audio.playbackRate = playbackRate;
                  const d = audio.duration;
                  if (Number.isFinite(d) && d > 0) {
                    setTotalDurationMs(Math.round(d * 1000));
                  }

                  const pending = pendingSeekRef.current;
                  if (pending && !pending.appliedAudio) {
                    pending.appliedAudio = true;
                    applySeekOnAudio(audio, pending.timeSec, pending.segmentId);
                  }
                }}
                onTimeUpdate={handleTimeUpdate}
                onPause={() => setIsPlaying(false)}
                onPlay={(e) => {
                  e.currentTarget.playbackRate = playbackRate;
                  setIsPlaying(true);
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  setCurrentTimeMs(0);
                  updateActiveSegment(null);
                }}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Tooltip
                  content={isPlaying ? 'Pause audio' : 'Play audio'}
                  shortcut="Space"
                >
                  <button
                    type="button"
                    onClick={togglePlayback}
                    aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                    className="inline-flex items-center justify-center gap-2 min-h-10 py-2 px-5 rounded-full bg-accent text-on-accent hover:bg-accent-hover type-button transition-[background-color,transform] duration-150 shrink-0 cursor-pointer active:scale-[0.98]"
                  >
                    {isPlaying ? (
                      <Pause size={16} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Play size={16} strokeWidth={2.2} aria-hidden="true" />
                    )}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                </Tooltip>

                <Tooltip content="Rewind 5 seconds" shortcut="J">
                  <button
                    type="button"
                    onClick={() => seekBySeconds(-SEEK_STEP_SECONDS)}
                    aria-label="Rewind 5 seconds"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-studio-border bg-surface/85 text-studio-ink hover:bg-studio-hover transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
                  >
                    <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </Tooltip>

                <Tooltip content="Forward 5 seconds" shortcut="K">
                  <button
                    type="button"
                    onClick={() => seekBySeconds(SEEK_STEP_SECONDS)}
                    aria-label="Forward 5 seconds"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-studio-border bg-surface/85 text-studio-ink hover:bg-studio-hover transition-[color,background-color] duration-150 shrink-0 cursor-pointer"
                  >
                    <RotateCw size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </Tooltip>

                {/* Studio progress bar scrubber */}
                <div className="relative flex-1 min-w-[160px] flex items-center h-6">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-surface/80 border border-studio-border/60 overflow-hidden"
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
                    onChange={handleSeek}
                    aria-label="Audio playback position"
                    className="relative w-full h-5 opacity-90 accent-accent cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-studio-border type-caption">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="type-mono text-studio-muted">
                    <span className="text-accent">
                      {formatDurationMs(currentTimeMs)}
                    </span>{' '}
                    / {formatDurationMs(totalDurationMs)}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-studio-muted">
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full ${
                        isPlaying ? 'bg-mint animate-pulse' : 'bg-mint'
                      }`}
                    />
                    <Headphones size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Authenticated stream</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="hidden md:inline type-mono text-studio-muted">
                    Space play · J/K ±5s
                  </span>

                  <div
                    role="group"
                    aria-label="Playback speed"
                    className="inline-flex items-center gap-1"
                  >
                    {PLAYBACK_SPEEDS.map((speed) => {
                      const isSelected = playbackRate === speed;
                      return (
                        <button
                          key={speed}
                          type="button"
                          onClick={() => setPlaybackRate(speed)}
                          aria-pressed={isSelected}
                          aria-label={`Set playback speed to ${speed}x`}
                          className={[
                            'px-2.5 py-0.5 rounded-full type-pill tabular-nums border transition-[background-color,color,border-color] duration-150 cursor-pointer',
                            isSelected
                              ? 'bg-accent text-on-accent border-accent'
                              : 'bg-surface/85 border-studio-border text-studio-muted hover:text-studio-ink hover:border-accent/45',
                          ].join(' ')}
                        >
                          {speed}x
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </Card>
      </section>

      {/* Main Transcript (7 cols) + Right Tabbed Workspace (5 cols) */}
      <TranscriptionPanel
        recording={recording}
        recordingId={recording.id}
        recordingTitle={recording.title}
        suggestedLanguage={suggestedLanguage}
        transcriptionState={transcriptionState}
        activeSegmentId={activeSegmentId}
        highlightedSegmentId={parsedTargetSegmentId}
        isPlaying={isPlaying}
        audioReady={Boolean(audioUrl)}
        onSeekToTime={handleSeekToTime}
        onOpenRename={openRenameModal}
        onOpenDelete={() => setDeleteOpen(true)}
      />

      {/* Rename Modal */}
      <Modal
        isOpen={renameOpen}
        onClose={isRenaming ? undefined : () => setRenameOpen(false)}
        title="Rename recording"
        description="Update the display title for this audio recording."
      >
        <form onSubmit={handleConfirmRename} className="space-y-4">
          <Input
            label="Recording title"
            value={renameValue}
            maxLength={255}
            onChange={(e) => {
              setRenameValue(e.target.value);
              if (renameError) setRenameError('');
            }}
            error={renameError}
            disabled={isRenaming}
            autoFocus
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => setRenameOpen(false)}
              disabled={isRenaming}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={isRenaming}>
              Save Title
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Modal */}
      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleConfirmDelete}
        title={`Delete '${recording.title}'?`}
        description="This action is permanent and removes both the audio file and any saved transcription."
        cancelLabel="Cancel"
        confirmLabel="Delete Recording"
        confirmVariant="danger"
        isConfirming={isDeleting}
      />
    </div>
  );
}
