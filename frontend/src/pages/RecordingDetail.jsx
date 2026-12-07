import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  FileQuestion,
  Loader2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  deleteRecording,
  fetchRecordingAudioBlob,
  fetchRecordings,
  renameRecording,
} from '../api/recordings';
import TranscriptionPanel from '../components/transcription/TranscriptionPanel';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useTranscription } from '../hooks/useTranscription';
import { formatDurationMs, getRecordingSourceMeta } from '../lib/audio';
import { formatDetailedDate } from '../lib/formatDate';

function findActiveSegmentId(segments, currentTimeSec) {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return null;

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

  return null;
}

export default function RecordingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const numericId = Number(id);

  const [recording, setRecording] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  // Authenticated audio playback state
  const audioRef = useRef(null);
  const audioObjectUrlRef = useRef(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [totalDurationMs, setTotalDurationMs] = useState(0);

  // Active segment synchronization (updated only when segment ID actually changes)
  const [activeSegmentId, setActiveSegmentId] = useState(null);
  const activeSegmentIdRef = useRef(null);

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

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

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
      const nextSec = nextMs / 1000;
      audio.currentTime = nextSec;
      updateActiveSegment(findActiveSegmentId(segmentsRef.current, nextSec));
    }
  };

  const handleSeekToTime = useCallback(
    async (startSec) => {
      const audio = audioRef.current;
      if (!audio || !audioUrl || !Number.isFinite(startSec)) return;

      const clampedSec = Math.max(0, startSec);
      audio.currentTime = clampedSec;
      setCurrentTimeMs(Math.round(clampedSec * 1000));
      updateActiveSegment(findActiveSegmentId(segmentsRef.current, clampedSec));

      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    [audioUrl, updateActiveSegment]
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
        <Skeleton className="h-6 w-40" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-surface border border-border rounded-xl p-6 space-y-4">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-12 w-full" />
          </div>
          <div className="lg:col-span-7 bg-surface border border-border rounded-xl p-6 space-y-4">
            <Skeleton className="h-6 w-36" />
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
          className="bg-surface border border-danger/40 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger shrink-0 mt-0.5"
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
  const sourceMeta = getRecordingSourceMeta(recording.source);

  return (
    <div className="space-y-6">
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

      {/* Desktop two-column / Mobile single-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Recording metadata & authenticated audio player */}
        <section className="lg:col-span-5 lg:sticky lg:top-24 bg-surface border border-border rounded-xl p-6 space-y-5">
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="font-serif text-[26px] sm:text-[28px] font-semibold text-ink leading-tight break-words">
                {recording.title}
              </h1>
              <Badge variant={sourceMeta.variant}>{sourceMeta.label}</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
              <span>Created {formatDetailedDate(recording.created_at)}</span>
              <span>·</span>
              <span className="font-mono">
                Duration {formatDurationMs(totalDurationMs)}
              </span>
            </div>
          </div>

          {audioLoading ? (
            <div className="flex items-center gap-2.5 text-sm text-ink-secondary py-2">
              <Loader2
                size={18}
                strokeWidth={1.75}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <span>Loading audio player…</span>
            </div>
          ) : audioError ? (
            <p className="text-sm text-danger" role="alert">
              {audioError}
            </p>
          ) : audioUrl ? (
            <div className="space-y-3">
              <audio
                ref={audioRef}
                src={audioUrl}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    setTotalDurationMs(Math.round(d * 1000));
                  }
                }}
                onTimeUpdate={handleTimeUpdate}
                onPause={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                onEnded={() => {
                  setIsPlaying(false);
                  setCurrentTimeMs(0);
                  updateActiveSegment(null);
                }}
              />

              <div className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={isPlaying ? Pause : Play}
                  onClick={togglePlayback}
                  aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </Button>

                <input
                  type="range"
                  min={0}
                  max={maxSliderMs}
                  value={Math.min(currentTimeMs, maxSliderMs)}
                  onChange={handleSeek}
                  aria-label="Audio playback position"
                  className="flex-1 min-w-0 accent-accent cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span className="font-mono text-ink-secondary tabular-nums">
                  {formatDurationMs(currentTimeMs)} /{' '}
                  {formatDurationMs(totalDurationMs)}
                </span>
                <span>Authenticated stream</span>
              </div>
            </div>
          ) : null}
        </section>

        {/* Right column: Transcription panel & interactive segments */}
        <div className="lg:col-span-7">
          <TranscriptionPanel
            recordingId={recording.id}
            recordingTitle={recording.title}
            transcriptionState={transcriptionState}
            activeSegmentId={activeSegmentId}
            isPlaying={isPlaying}
            audioReady={Boolean(audioUrl)}
            onSeekToTime={handleSeekToTime}
          />
        </div>
      </div>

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
      <Modal
        isOpen={deleteOpen}
        onClose={isDeleting ? undefined : () => setDeleteOpen(false)}
        title={`Delete '${recording.title}'?`}
        description="This action is permanent and removes both the audio file and any saved transcription."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteOpen(false)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleConfirmDelete}
              loading={isDeleting}
            >
              Delete Recording
            </Button>
          </>
        }
      />
    </div>
  );
}
