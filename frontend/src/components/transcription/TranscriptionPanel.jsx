import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Download,
  FilePlus2,
  Languages,
  ListChecks,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { exportTranscriptionText } from '../../api/transcriptions';
import { useTranscription } from '../../hooks/useTranscription';
import {
  formatDurationMs,
  formatTranscriptLanguageLabel,
} from '../../lib/audio';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';
import AiNotesModal from './AiNotesModal';
import AiSummaryModal from './AiSummaryModal';
import SaveTranscriptNoteModal from './SaveTranscriptNoteModal';
import TranscriptSegments from './TranscriptSegments';

const MAX_RETRIES = 3;

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect' },
  { value: 'en-IN', label: 'English (en-IN)' },
  { value: 'hi-IN', label: 'Hindi (hi-IN)' },
  { value: 'gu-IN', label: 'Gujarati (gu-IN)' },
];

function buildFallbackExportFilename(recordingTitle, recordingId) {
  const safeTitle = (recordingTitle || '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  return `${safeTitle || `recording_${recordingId}`}_transcript.txt`;
}

export default function TranscriptionPanel({
  recordingId,
  recordingTitle = '',
  transcriptionState = null,
  activeSegmentId = null,
  highlightedSegmentId = null,
  isPlaying = false,
  audioReady = false,
  onSeekToTime,
}) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [noteModalMode, setNoteModalMode] = useState(null); // 'full' | 'selected' | null
  const [aiNotesModalOpen, setAiNotesModalOpen] = useState(false);
  const [aiSummaryModalOpen, setAiSummaryModalOpen] = useState(false);
  const [lastSavedAiNote, setLastSavedAiNote] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const isExportingRef = useRef(false);

  // Use lifted hook state from RecordingDetail when provided, or fallback safely
  const internalState = useTranscription(
    transcriptionState ? null : recordingId
  );
  const state = transcriptionState || internalState;

  const {
    transcription,
    status,
    isLoading,
    isSubmitting,
    editingSegmentId,
    pollingStoppedByErrors,
    error,
    elapsedSeconds,
    isPendingTooLong,
    start,
    retry,
    editSegment,
    refresh,
  } = state;

  // Reset segment selection and modal when switching recordings
  useEffect(() => {
    setSelectedIds([]);
    setNoteModalMode(null);
    setAiNotesModalOpen(false);
    setAiSummaryModalOpen(false);
    setLastSavedAiNote(null);
  }, [recordingId]);

  const handleStart = async () => {
    try {
      const created = await start(selectedLanguage || null);
      if (created) {
        showToast({
          title: 'Transcription queued',
          message: 'Your audio has been queued for transcription.',
          variant: 'success',
        });
      }
    } catch (err) {
      const message =
        typeof err?.response?.data?.detail === 'string'
          ? err.response.data.detail
          : 'Could not start transcription.';
      showToast({
        title: 'Transcription error',
        message,
        variant: 'error',
      });
    }
  };

  const handleRetry = async () => {
    try {
      const updated = await retry();
      if (updated) {
        showToast({
          title: 'Retry queued',
          message: 'Retrying transcription job.',
          variant: 'success',
        });
      }
    } catch (err) {
      const message =
        typeof err?.response?.data?.detail === 'string'
          ? err.response.data.detail
          : 'Could not retry transcription.';
      showToast({
        title: 'Retry failed',
        message,
        variant: 'error',
      });
    }
  };

  const handleToggleSelect = (segmentId) => {
    setSelectedIds((prev) =>
      prev.includes(segmentId)
        ? prev.filter((id) => id !== segmentId)
        : [...prev, segmentId]
    );
  };

  const handleSaveSegment = async (segmentId, nextText) => {
    const updated = await editSegment(segmentId, nextText);
    if (updated) {
      showToast({
        title: 'Segment updated',
        message: 'Transcript text and full transcript were updated.',
        variant: 'success',
      });
    }
  };

  const handleNoteSaved = (createdNote, mode) => {
    setNoteModalMode(null);
    if (mode === 'selected') {
      setSelectedIds([]);
    }
    showToast({
      title: 'Note created',
      message: `'${createdNote.title}' was saved to My Notes.`,
      variant: 'success',
    });
  };

  const handleAiNoteSaved = (createdNote) => {
    setAiNotesModalOpen(false);
    setLastSavedAiNote(createdNote);
    showToast({
      title: 'AI note saved',
      message: `'${createdNote.title}' was saved to My Notes.`,
      variant: 'success',
    });
  };

  const handleAiSummarySaved = (createdNote) => {
    setAiSummaryModalOpen(false);
    setLastSavedAiNote(createdNote);
    showToast({
      title: 'Summary saved',
      message: `'${createdNote.title}' was saved to My Notes.`,
      variant: 'success',
    });
  };

  const handleExportTxt = async () => {
    if (!recordingId || isExportingRef.current) return;

    isExportingRef.current = true;
    setIsExporting(true);
    let tempUrl = null;

    try {
      const { blob, filename } = await exportTranscriptionText(recordingId);
      const downloadName =
        filename || buildFallbackExportFilename(recordingTitle, recordingId);

      tempUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = tempUrl;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      showToast({
        title: 'Transcript downloaded',
        message: `Saved as ${downloadName}`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = !err?.response
        ? "Can't reach the server, try again."
        : typeof err.response.data?.detail === 'string'
        ? err.response.data.detail
        : 'Unable to export transcript right now.';
      showToast({
        title: 'Export failed',
        message,
        variant: 'error',
      });
    } finally {
      if (tempUrl) {
        URL.revokeObjectURL(tempUrl);
      }
      isExportingRef.current = false;
      setIsExporting(false);
    }
  };

  const retryCount = transcription?.retry_count ?? 0;
  const retriesRemaining = Math.max(0, MAX_RETRIES - retryCount);
  const retryLimitReached = retryCount >= MAX_RETRIES;
  const hasTranscriptText = Boolean(transcription?.full_text?.trim());

  return (
    <section
      aria-labelledby="transcription-heading"
      aria-live="polite"
      className="bg-surface border border-border rounded-xl p-6 sm:p-8 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2
            id="transcription-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Transcription
          </h2>
          <p className="text-xs text-ink-muted">
            Automatic speech-to-text powered by the background transcription worker.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status === 'completed' ? (
            <>
              <Badge variant="neutral">
                <Languages size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{formatTranscriptLanguageLabel(transcription?.language)}</span>
              </Badge>
              <Badge variant="success">
                <CheckCircle2 size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>Completed</span>
              </Badge>
            </>
          ) : status === 'pending' ? (
            <Badge variant="neutral">Pending</Badge>
          ) : status === 'processing' ? (
            <Badge variant="accent">Processing</Badge>
          ) : status === 'failed' ? (
            <Badge variant="danger">Failed</Badge>
          ) : null}
        </div>
      </div>

      {/* Initial loading skeleton */}
      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading transcription">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : status === null ? (
        /* State 1: No transcription yet */
        <div className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-sm text-danger">
                <AlertCircle
                  size={18}
                  strokeWidth={1.75}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                onClick={refresh}
              >
                Refresh
              </Button>
            </div>
          ) : null}

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 max-w-xs space-y-1.5">
              <label
                htmlFor="transcription-language"
                className="block text-sm font-medium text-ink"
              >
                Spoken language
              </label>
              <select
                id="transcription-language"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                disabled={isSubmitting}
                className="w-full h-10 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent transition-[border-color] duration-150 ease-in-out disabled:bg-sunken disabled:text-ink-muted"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              variant="primary"
              leftIcon={Sparkles}
              loading={isSubmitting}
              onClick={handleStart}
            >
              Transcribe
            </Button>
          </div>
        </div>
      ) : status === 'pending' ? (
        /* State 2: Pending */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-sunken border border-border rounded-xl p-4">
            <div className="flex items-center gap-3">
              <Loader2
                size={18}
                strokeWidth={1.75}
                className="animate-spin text-accent shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-ink">Waiting to start</p>
                <p className="text-xs text-ink-secondary">
                  Queued for the background worker…
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {formatDurationMs(elapsedSeconds * 1000)}
            </span>
          </div>

          {isPendingTooLong ? (
            <div
              role="status"
              className="rounded-lg border border-warning/35 bg-warning/15 p-3.5 flex items-start gap-2.5 text-xs text-ink"
            >
              <AlertCircle
                size={16}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5 text-ink"
                aria-hidden="true"
              />
              <span>
                This job has been waiting for over 60 seconds. Check that the
                background transcription worker is running.
              </span>
            </div>
          ) : null}

          {pollingStoppedByErrors || error ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-danger">
                <AlertCircle
                  size={16}
                  strokeWidth={1.75}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                onClick={refresh}
              >
                Refresh
              </Button>
            </div>
          ) : null}
        </div>
      ) : status === 'processing' ? (
        /* State 3: Processing */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-sunken border border-border rounded-xl p-4">
            <div className="flex items-center gap-3">
              <Loader2
                size={18}
                strokeWidth={1.75}
                className="animate-spin text-accent shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-ink">Transcribing</p>
                <p className="text-xs text-ink-secondary">
                  Converting audio and recognizing speech…
                </p>
              </div>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {formatDurationMs(elapsedSeconds * 1000)}
            </span>
          </div>

          {pollingStoppedByErrors || error ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-xs text-danger">
                <AlertCircle
                  size={16}
                  strokeWidth={1.75}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                onClick={refresh}
              >
                Refresh
              </Button>
            </div>
          ) : null}
        </div>
      ) : status === 'completed' ? (
        /* State 4: Completed */
        <div className="space-y-6">
          {/* Transcript Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                leftIcon={FilePlus2}
                disabled={!hasTranscriptText}
                onClick={() => setNoteModalMode('full')}
              >
                Save Full Transcript as Note
              </Button>

              <Button
                variant="secondary"
                size="sm"
                leftIcon={Sparkles}
                disabled={!hasTranscriptText}
                onClick={() => setAiNotesModalOpen(true)}
                className="border-accent/40 text-accent-hover hover:bg-accent-soft/60"
              >
                Generate AI Notes
              </Button>

              <Button
                variant="secondary"
                size="sm"
                leftIcon={ClipboardList}
                disabled={!hasTranscriptText}
                onClick={() => setAiSummaryModalOpen(true)}
              >
                Summarize
              </Button>

              <Button
                variant="secondary"
                size="sm"
                leftIcon={CheckSquare}
                disabled={!hasTranscriptText}
                onClick={() =>
                  navigate('/ai-workspace?tool=action_items', {
                    state: {
                      prefillTool: 'action_items',
                      prefillSourceType: 'recording',
                      prefillSourceId: recordingId,
                    },
                  })
                }
              >
                Action Items
              </Button>

              <Button
                variant="secondary"
                size="sm"
                leftIcon={ListChecks}
                disabled={selectedIds.length === 0}
                onClick={() => setNoteModalMode('selected')}
              >
                Save Selected as Note
                {selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
              </Button>

              {selectedIds.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={X}
                  onClick={() => setSelectedIds([])}
                >
                  Clear ({selectedIds.length})
                </Button>
              ) : null}
            </div>

            <Button
              variant="secondary"
              size="sm"
              leftIcon={Download}
              loading={isExporting}
              disabled={!hasTranscriptText}
              onClick={handleExportTxt}
            >
              Download Transcript
            </Button>
          </div>

          {lastSavedAiNote ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2
                  size={15}
                  strokeWidth={1.75}
                  className="text-success shrink-0"
                  aria-hidden="true"
                />
                <span className="text-ink truncate">
                  Saved{' '}
                  <strong className="font-medium">{lastSavedAiNote.title}</strong>{' '}
                  to My Notes.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to={`/notes/${lastSavedAiNote.id}`}
                  className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover transition-[color] duration-150"
                >
                  <span>Open note</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => setLastSavedAiNote(null)}
                  aria-label="Dismiss saved note banner"
                  className="p-0.5 rounded text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                >
                  <X size={14} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Full transcript
            </h3>
            {hasTranscriptText ? (
              <p className="text-base leading-[1.7] text-ink whitespace-pre-wrap break-words">
                {transcription.full_text}
              </p>
            ) : (
              <p className="text-sm text-ink-muted italic">
                No speech was recognized in this recording.
              </p>
            )}
          </div>

          <TranscriptSegments
            segments={transcription?.segments}
            activeSegmentId={activeSegmentId}
            highlightedSegmentId={highlightedSegmentId}
            isPlaying={isPlaying}
            audioReady={audioReady}
            selectedIds={selectedIds}
            savingSegmentId={editingSegmentId}
            onToggleSelect={handleToggleSelect}
            onSeek={onSeekToTime}
            onSaveSegment={handleSaveSegment}
          />

          <SaveTranscriptNoteModal
            isOpen={Boolean(noteModalMode)}
            mode={noteModalMode || 'full'}
            recordingId={recordingId}
            recordingTitle={recordingTitle}
            segmentIds={selectedIds}
            onClose={() => setNoteModalMode(null)}
            onSuccess={handleNoteSaved}
          />

          <AiNotesModal
            isOpen={aiNotesModalOpen}
            recordingId={recordingId}
            recordingTitle={recordingTitle}
            transcriptionLanguage={transcription?.language || ''}
            onClose={() => setAiNotesModalOpen(false)}
            onSaved={handleAiNoteSaved}
          />

          <AiSummaryModal
            isOpen={aiSummaryModalOpen}
            recordingId={recordingId}
            recordingTitle={recordingTitle}
            transcriptionLanguage={transcription?.language || ''}
            onClose={() => setAiSummaryModalOpen(false)}
            onSaved={handleAiSummarySaved}
          />
        </div>
      ) : status === 'failed' ? (
        /* State 5: Failed */
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-xl border border-danger/35 bg-danger/10 p-4 space-y-2"
          >
            <div className="flex items-start gap-2.5 text-sm font-medium text-danger">
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                {transcription?.error_message || 'Transcription failed.'}
              </span>
            </div>
            <p className="text-xs text-ink-secondary pl-7">
              Retries used: {retryCount} of {MAX_RETRIES} (
              {retriesRemaining}{' '}
              {retriesRemaining === 1 ? 'retry' : 'retries'} remaining)
            </p>
          </div>

          {error ? (
            <p className="text-xs text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              leftIcon={RotateCcw}
              loading={isSubmitting}
              disabled={retryLimitReached}
              onClick={handleRetry}
            >
              Retry Transcription
            </Button>

            {retryLimitReached ? (
              <p className="text-xs text-ink-muted">
                Maximum retry limit ({MAX_RETRIES} retries) reached.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
