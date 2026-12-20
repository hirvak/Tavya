import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FilePlus2,
  FileText,
  Info,
  Languages,
  ListChecks,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { fetchAiSettings } from '../../api/aiConfig';
import { exportTranscription } from '../../api/transcriptions';
import { useSegmentTranslations } from '../../hooks/useSegmentTranslations';
import { useTranscription } from '../../hooks/useTranscription';
import {
  TRANSCRIPTION_LANGUAGE_OPTIONS,
  formatDurationMs,
  formatTranscriptLanguageLabel,
  getRecordingSourceMeta,
} from '../../lib/audio';
import { formatDetailedDate } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { Select } from '../ui/Input';
import Skeleton from '../ui/Skeleton';
import Tabs from '../ui/Tabs';
import { useToast } from '../ui/Toast';
import AiLockedState from '../ai/AiLockedState';
import AiNotesModal from './AiNotesModal';
import AiSummaryModal from './AiSummaryModal';
import SaveTranscriptNoteModal from './SaveTranscriptNoteModal';
import SegmentTranslationSection from './SegmentTranslationSection';
import TranscriptSegments from './TranscriptSegments';

const MAX_RETRIES = 3;

function buildFallbackExportFilename(
  recordingTitle,
  recordingId,
  format = 'txt',
  targetLanguage = null
) {
  const safeTitle = (recordingTitle || '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  const base = safeTitle || `recording_${recordingId}`;
  const langSuffix = targetLanguage ? `_${targetLanguage}` : '';
  return `${base}_transcript${langSuffix}.${format}`;
}

async function extractBlobApiError(err, fallback) {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }

  const data = err.response.data;
  if (typeof data?.detail === 'string' && data.detail.trim()) {
    return data.detail;
  }

  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (typeof parsed?.detail === 'string' && parsed.detail.trim()) {
        return parsed.detail;
      }
    } catch {
      // Ignore non-JSON error blobs
    }
  }

  return fallback;
}

const VALID_LANGUAGE_VALUES = new Set(
  TRANSCRIPTION_LANGUAGE_OPTIONS.map((opt) => opt.value).filter(Boolean)
);

function readDefaultLanguagePref(suggestedLanguage = '') {
  try {
    const saved = localStorage.getItem('voicenote_default_language') || '';
    if (saved) return saved;
  } catch {
    // Ignore storage read errors and fall back cleanly
  }
  return VALID_LANGUAGE_VALUES.has(suggestedLanguage) ? suggestedLanguage : '';
}

export default function TranscriptionPanel({
  recording = null,
  recordingId,
  recordingTitle = '',
  suggestedLanguage = '',
  transcriptionState = null,
  activeSegmentId = null,
  highlightedSegmentId = null,
  isPlaying = false,
  audioReady = false,
  onSeekToTime,
  onOpenRename,
  onOpenDelete,
}) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [selectedLanguage, setSelectedLanguage] = useState(() =>
    readDefaultLanguagePref(suggestedLanguage)
  );
  const [enableDiarization, setEnableDiarization] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('notes');
  const [selectedIds, setSelectedIds] = useState([]);
  const [noteModalMode, setNoteModalMode] = useState(null); // 'full' | 'selected' | null
  const [aiNotesModalOpen, setAiNotesModalOpen] = useState(false);
  const [aiSummaryModalOpen, setAiSummaryModalOpen] = useState(false);
  const [lastSavedAiNote, setLastSavedAiNote] = useState(null);
  const [exportingKey, setExportingKey] = useState(null);
  const [translationDisplayMode, setTranslationDisplayMode] = useState('both');
  const [followAudio, setFollowAudio] = useState(true);
  const [transcriptSearchQuery, setTranscriptSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [aiAccess, setAiAccess] = useState({
    loading: true,
    unlocked: false,
    mode: 'unset',
    reason: '',
  });
  const isExportingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchAiSettings({ signal: controller.signal })
      .then((cfg) => {
        if (controller.signal.aborted) return;
        setAiAccess({
          loading: false,
          unlocked: Boolean(cfg?.ai_access_unlocked),
          mode: cfg?.mode || cfg?.selected_provider || 'unset',
          reason: cfg?.ai_lock_reason || '',
        });
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err?.code === 'ERR_CANCELED' ||
          err?.name === 'CanceledError'
        ) {
          return;
        }
        setAiAccess((prev) => ({ ...prev, loading: false }));
      });
    return () => controller.abort();
  }, []);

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

  const translationState = useSegmentTranslations({
    recordingId,
    transcriptionId: transcription?.id ?? null,
    status,
    segments: transcription?.segments || [],
  });

  const translatedSegmentsById = useMemo(() => {
    const items = translationState.activeTranslation?.segments;
    if (!Array.isArray(items) || items.length === 0) return null;
    const map = {};
    for (const item of items) {
      map[item.segment_id] = item;
    }
    return map;
  }, [translationState.activeTranslation]);

  // Reset segment selection, search, and modals when switching recordings
  useEffect(() => {
    setSelectedLanguage(readDefaultLanguagePref(suggestedLanguage));
    setEnableDiarization(false);
    setSelectedIds([]);
    setNoteModalMode(null);
    setAiNotesModalOpen(false);
    setAiSummaryModalOpen(false);
    setLastSavedAiNote(null);
    setTranslationDisplayMode('both');
    setFollowAudio(true);
    setTranscriptSearchQuery('');
    setActiveMatchIdx(0);
  }, [recordingId, suggestedLanguage]);

  const trimmedSearchQuery = transcriptSearchQuery.trim();

  const matchingSegmentIds = useMemo(() => {
    const segList = transcription?.segments;
    if (!trimmedSearchQuery || !Array.isArray(segList) || segList.length === 0) {
      return [];
    }

    const needle = trimmedSearchQuery.toLowerCase();
    const hasTranslation = Boolean(
      translatedSegmentsById &&
        translationState.selectedTargetLanguage &&
        translationDisplayMode !== 'original'
    );

    const ids = [];
    for (const seg of segList) {
      const originalText =
        typeof seg?.text === 'string' ? seg.text.toLowerCase() : '';
      const translatedText =
        hasTranslation && typeof translatedSegmentsById?.[seg.id]?.translated_text === 'string'
          ? translatedSegmentsById[seg.id].translated_text.toLowerCase()
          : '';

      const matches =
        translationDisplayMode === 'translated' && hasTranslation
          ? translatedText.includes(needle)
          : translationDisplayMode === 'both' && hasTranslation
          ? originalText.includes(needle) || translatedText.includes(needle)
          : originalText.includes(needle);

      if (matches) {
        ids.push(seg.id);
      }
    }
    return ids;
  }, [
    transcription?.segments,
    trimmedSearchQuery,
    translatedSegmentsById,
    translationState.selectedTargetLanguage,
    translationDisplayMode,
  ]);

  const safeMatchIdx =
    matchingSegmentIds.length > 0
      ? Math.min(activeMatchIdx, matchingSegmentIds.length - 1)
      : 0;
  const focusedMatchSegmentId =
    matchingSegmentIds.length > 0 ? matchingSegmentIds[safeMatchIdx] : null;

  const handleSearchChange = (event) => {
    setTranscriptSearchQuery(event.target.value);
    setActiveMatchIdx(0);
  };

  const handleClearSearch = () => {
    setTranscriptSearchQuery('');
    setActiveMatchIdx(0);
  };

  const handlePrevMatch = () => {
    if (matchingSegmentIds.length === 0) return;
    setActiveMatchIdx(
      (safeMatchIdx - 1 + matchingSegmentIds.length) %
        matchingSegmentIds.length
    );
  };

  const handleNextMatch = () => {
    if (matchingSegmentIds.length === 0) return;
    setActiveMatchIdx((safeMatchIdx + 1) % matchingSegmentIds.length);
  };

  const handleStart = async () => {
    try {
      const created = await start({
        language: selectedLanguage || null,
        enableDiarization,
      });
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
      translationState.invalidateSegment(segmentId, updated.text);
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

  const handleExport = async (format = 'txt', targetLanguage = null) => {
    if (!recordingId || isExportingRef.current) return;

    const key = `${targetLanguage || 'original'}:${format}`;
    isExportingRef.current = true;
    setExportingKey(key);
    let tempUrl = null;

    try {
      const { blob, filename } = await exportTranscription(recordingId, {
        format,
        targetLanguage,
      });
      const downloadName =
        filename ||
        buildFallbackExportFilename(
          recordingTitle,
          recordingId,
          format,
          targetLanguage
        );

      tempUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = tempUrl;
      anchor.download = downloadName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      showToast({
        title: `${format.toUpperCase()} downloaded`,
        message: `Saved as ${downloadName}`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = await extractBlobApiError(
        err,
        `Unable to export ${format.toUpperCase()} transcript right now.`
      );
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
      setExportingKey(null);
    }
  };

  const handleTranslateSegments = async ({ forceRefresh = false } = {}) => {
    try {
      const result = await translationState.translateNow({ forceRefresh });
      if (result) {
        showToast({
          title: forceRefresh ? 'Translation updated' : 'Segments translated',
          message: `Translated ${result.translated_segment_count} of ${result.total_segment_count} segments.`,
          variant: 'success',
        });
      }
    } catch {
      // Error state is already stored in translationState.translationError
    }
  };

  const retryCount = transcription?.retry_count ?? 0;
  const retriesRemaining = Math.max(0, MAX_RETRIES - retryCount);
  const retryLimitReached = retryCount >= MAX_RETRIES;
  const hasTranscriptText = Boolean(transcription?.full_text?.trim());
  const segments = transcription?.segments || [];
  const hasSegments = segments.length > 0;
  const hasChunkProgress =
    typeof transcription?.total_chunks === 'number' &&
    transcription.total_chunks > 0 &&
    typeof transcription?.completed_chunks === 'number';
  const requestedLang = transcription?.requested_language || null;
  const detectedLang = transcription?.language || null;
  const displayLanguageCode = detectedLang || requestedLang;
  const languageSummaryLabel = (() => {
    const primary = formatTranscriptLanguageLabel(displayLanguageCode);
    if (!requestedLang && detectedLang) {
      return `${primary} (Auto-detected)`;
    }
    if (
      requestedLang &&
      detectedLang &&
      requestedLang.toLowerCase() !== detectedLang.toLowerCase()
    ) {
      return `${formatTranscriptLanguageLabel(requestedLang)} · Detected: ${primary}`;
    }
    return primary;
  })();

  const wordCount = hasTranscriptText
    ? transcription.full_text.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const sourceMeta = recording ? getRecordingSourceMeta(recording.source) : null;
  const hasCompleteTranslation = Boolean(
    translationState.activeTranslation &&
      translationState.activeTranslation.total_segment_count > 0 &&
      translationState.activeTranslation.translated_segment_count >=
        translationState.activeTranslation.total_segment_count
  );
  const inspectorTabs = [
    {
      value: 'notes',
      label: 'Notes',
      icon: FileText,
      badge: selectedIds.length > 0 ? selectedIds.length : null,
    },
    { value: 'ai', label: 'AI', icon: Sparkles },
    { value: 'details', label: 'Details', icon: Info },
    { value: 'export', label: 'Export', icon: Download },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Transcript Column (7 cols) */}
      <Card
        as="section"
        padding="lg"
        aria-labelledby="transcription-heading"
        aria-live="polite"
        className="lg:col-span-7 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <p className="type-eyebrow text-ink-muted">
              Transcript
            </p>
            <h2
              id="transcription-heading"
              className="type-section-title text-ink"
            >
              Transcription
            </h2>
            {status === 'completed' ? (
              <p className="type-caption text-ink-secondary flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{languageSummaryLabel}</span>
                {transcription?.enable_diarization ? (
                  <>
                    <span aria-hidden="true" className="text-ink-muted">·</span>
                    <span className="inline-flex items-center gap-1 text-sage type-label">
                      <Users size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>Speaker threads active</span>
                    </span>
                  </>
                ) : null}
                {hasSegments ? (
                  <>
                    <span aria-hidden="true" className="text-ink-muted">·</span>
                    <span className="tabular-nums">
                      {segments.length} segments
                    </span>
                  </>
                ) : null}
              </p>
            ) : (
              <p className="type-caption">
                Automatic speech-to-text powered by the background transcription worker.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status === 'completed' ? (
              <Badge variant="success" dot>
                <span>Completed</span>
              </Badge>
            ) : status === 'pending' ? (
              <Badge variant="warning" dot>
                Pending
              </Badge>
            ) : status === 'processing' ? (
              <Badge variant="accent" dot>
                Processing
              </Badge>
            ) : status === 'failed' ? (
              <Badge variant="danger" dot>
                Failed
              </Badge>
            ) : null}
          </div>
        </div>

        {/* Initial loading skeleton */}
        {isLoading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading transcription">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : status === null ? (
          /* State 1: No transcription yet */
          <div className="space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-sm text-danger-ink">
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

            <div className="bg-sunken/70 border border-border rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <Select
                  id="transcription-language"
                  label="Spoken language"
                  value={selectedLanguage}
                  onChange={(e) => setSelectedLanguage(e.target.value)}
                  disabled={isSubmitting}
                  className="flex-1 max-w-xs"
                >
                  {TRANSCRIPTION_LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'auto'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                <Button
                  variant="primary"
                  leftIcon={Sparkles}
                  loading={isSubmitting}
                  onClick={handleStart}
                >
                  Transcribe
                </Button>
              </div>

              <label
                htmlFor="transcription-enable-diarization"
                className="inline-flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="transcription-enable-diarization"
                  type="checkbox"
                  checked={enableDiarization}
                  disabled={isSubmitting}
                  onChange={(e) => setEnableDiarization(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-border accent-accent cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="text-xs text-ink-secondary leading-relaxed">
                  <strong className="font-medium text-ink">
                    Identify speakers (diarization)
                  </strong>
                  {' — '}
                  Separate speaker turns with chunk-scoped labels (optional).
                </span>
              </label>
            </div>
          </div>
        ) : status === 'pending' ? (
          /* State 2: Pending */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-sunken/75 border border-border rounded-2xl p-4 sm:p-5">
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
                    Queued for the background worker
                    {transcription?.enable_diarization
                      ? ' with speaker diarization'
                      : ''}
                    …
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {transcription?.requested_language ? (
                  <Badge variant="neutral">
                    {formatTranscriptLanguageLabel(transcription.requested_language)}
                  </Badge>
                ) : null}
                <span className="type-mono text-ink-muted">
                  {formatDurationMs(elapsedSeconds * 1000)}
                </span>
              </div>
            </div>

            {isPendingTooLong ? (
              <div
                role="status"
                className="rounded-xl border border-warning/35 bg-warning-soft p-3.5 flex items-start gap-2.5 type-caption text-warning-ink"
              >
                <AlertCircle
                  size={16}
                  strokeWidth={1.75}
                  className="shrink-0 mt-0.5"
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
                className="rounded-xl border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-xs text-danger-ink">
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
            <div className="bg-sunken/75 border border-border rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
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
                      {hasChunkProgress
                        ? `Processed ${transcription.completed_chunks} of ${transcription.total_chunks} chunks…`
                        : 'Converting audio and recognizing speech. Longer recordings run asynchronously in chunks.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {transcription?.enable_diarization ? (
                    <Badge variant="sage">
                      <Users size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>Speakers</span>
                    </Badge>
                  ) : null}
                  {retryCount > 0 ? (
                    <Badge variant="neutral">
                      Attempt {retryCount + 1} of {MAX_RETRIES + 1}
                    </Badge>
                  ) : null}
                  <span className="type-mono text-ink-muted">
                    {formatDurationMs(elapsedSeconds * 1000)}
                  </span>
                </div>
              </div>

              {hasChunkProgress ? (
                <div className="h-2 w-full bg-surface border border-border rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-300 ease-out"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          6,
                          Math.round(
                            (transcription.completed_chunks /
                              transcription.total_chunks) *
                              100
                          )
                        )
                      )}%`,
                    }}
                  />
                </div>
              ) : null}
            </div>

            {pollingStoppedByErrors || error ? (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 text-xs text-danger-ink">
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
          /* State 4: Completed Transcript Reading Surface */
          <div className="space-y-6">
            {lastSavedAiNote ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/30 bg-success-soft px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    className="text-success-ink shrink-0"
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
                    className="inline-flex items-center gap-1 font-medium text-accent-hover hover:text-accent transition-[color] duration-150"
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

            <div className="space-y-2.5">
              <h3 className="type-eyebrow text-ink-muted">
                Full transcript
              </h3>
              {hasTranscriptText ? (
                <div className="bg-paper/75 border border-border rounded-2xl p-4 sm:p-5">
                  <p className="type-transcript text-ink whitespace-pre-wrap break-words max-w-[68ch]">
                    {transcription.full_text}
                  </p>
                </div>
              ) : (
                <p className="type-body-sm text-ink-muted italic">
                  No speech was recognized in this recording.
                </p>
              )}
            </div>

            {translationState.activeTranslation?.translated_text &&
            translationDisplayMode !== 'original' ? (
              <div className="space-y-2 rounded-2xl border border-sage-border bg-sage-soft/55 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="type-eyebrow text-sage">
                    Translated transcript (
                    {formatTranscriptLanguageLabel(
                      translationState.selectedTargetLanguage
                    )}
                    )
                  </h3>
                  <Badge variant="sage">
                    {translationState.selectedTargetLanguage}
                  </Badge>
                </div>
                <p className="type-transcript text-ink whitespace-pre-wrap break-words max-w-[68ch]">
                  {translationState.activeTranslation.translated_text}
                </p>
              </div>
            ) : null}

            {hasSegments ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-paper/75 px-3 py-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    size={15}
                    strokeWidth={1.75}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={transcriptSearchQuery}
                    onChange={handleSearchChange}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (e.shiftKey) {
                          handlePrevMatch();
                        } else {
                          handleNextMatch();
                        }
                      } else if (e.key === 'Escape' && transcriptSearchQuery) {
                        e.preventDefault();
                        handleClearSearch();
                      }
                    }}
                    placeholder="Find in transcript…"
                    aria-label="Search within transcript"
                    className="w-full min-h-10 py-1.5 bg-surface type-input text-ink placeholder:text-ink-muted rounded-xl border border-border focus:border-accent pl-9 pr-8"
                  />
                  {transcriptSearchQuery ? (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear transcript search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                {trimmedSearchQuery ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      aria-live="polite"
                      className="type-caption tabular-nums text-ink-secondary px-1.5"
                    >
                      {matchingSegmentIds.length > 0
                        ? `${safeMatchIdx + 1} of ${matchingSegmentIds.length}`
                        : '0 matches'}
                    </span>
                    <button
                      type="button"
                      onClick={handlePrevMatch}
                      disabled={matchingSegmentIds.length === 0}
                      aria-label="Previous search match"
                      title="Previous match (Shift+Enter)"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-surface text-ink-secondary hover:text-ink hover:border-accent/40 disabled:opacity-40 transition-[color,border-color] duration-150 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronUp size={15} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextMatch}
                      disabled={matchingSegmentIds.length === 0}
                      aria-label="Next search match"
                      title="Next match (Enter)"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-surface text-ink-secondary hover:text-ink hover:border-accent/40 disabled:opacity-40 transition-[color,border-color] duration-150 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <TranscriptSegments
              segments={segments}
              activeSegmentId={activeSegmentId}
              highlightedSegmentId={highlightedSegmentId}
              isPlaying={isPlaying}
              audioReady={audioReady}
              selectedIds={selectedIds}
              savingSegmentId={editingSegmentId}
              translatedSegmentsById={translatedSegmentsById}
              translationTargetLanguage={translationState.selectedTargetLanguage}
              translationDisplayMode={translationDisplayMode}
              followAudio={followAudio}
              onToggleFollowAudio={() => setFollowAudio((prev) => !prev)}
              searchQuery={trimmedSearchQuery}
              matchingSegmentIds={matchingSegmentIds}
              focusedMatchSegmentId={focusedMatchSegmentId}
              onToggleSelect={handleToggleSelect}
              onSeek={onSeekToTime}
              onSaveSegment={handleSaveSegment}
            />
          </div>
        ) : status === 'failed' ? (
          /* State 5: Failed */
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-xl border border-danger/35 bg-danger/10 p-4 space-y-2"
            >
              <div className="flex items-start gap-2.5 text-sm font-medium text-danger-ink">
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
              <p className="text-xs text-ink-muted pl-7">
                Language:{' '}
                {requestedLang
                  ? formatTranscriptLanguageLabel(requestedLang)
                  : 'Auto-detect'}
                {' · '}
                Speaker diarization:{' '}
                {transcription?.enable_diarization ? 'On' : 'Off'}
              </p>
            </div>

            {error ? (
              <p className="text-xs text-danger-ink" role="alert">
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
      </Card>

      {/* Right Tabbed Studio Panel (5 cols): Notes / AI / Details / Export */}
      <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-4" aria-label="Recording workspace tools">
        <Card padding="md" className="space-y-4">
          <Tabs
            items={inspectorTabs}
            value={inspectorTab}
            onChange={setInspectorTab}
            ariaLabel="Recording tools"
            variant="pill"
            className="w-full justify-between sm:justify-start"
          />

          {inspectorTab === 'notes' ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="font-sans text-sm font-semibold text-ink">
                  Save to My Notes
                </h3>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Turn the full transcript or hand-picked segments into an editable note.
                </p>
              </div>

              {status !== 'completed' ? (
                <div className="rounded-xl border border-border bg-sunken/60 p-4 text-xs text-ink-secondary leading-relaxed">
                  Complete transcription to save transcript notes or capture selected segments.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <Button
                    variant="primary"
                    leftIcon={FilePlus2}
                    disabled={!hasTranscriptText}
                    onClick={() => setNoteModalMode('full')}
                    className="w-full justify-start"
                  >
                    Save Full Transcript as Note
                  </Button>

                  <Button
                    variant="secondary"
                    leftIcon={ListChecks}
                    disabled={selectedIds.length === 0}
                    onClick={() => setNoteModalMode('selected')}
                    className="w-full justify-start"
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
                      className="w-full justify-start"
                    >
                      Clear selection ({selectedIds.length})
                    </Button>
                  ) : (
                    <p className="type-caption pt-1">
                      Tip: Check segments on the left to build a focused quote or topic note.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {inspectorTab === 'ai' ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="font-sans text-sm font-semibold text-ink">
                  AI Notes, Summary &amp; Translation
                </h3>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Generate structured study/meeting notes, extract action items, or translate timestamped segments.
                </p>
              </div>

              {status !== 'completed' ? (
                <div className="rounded-xl border border-border bg-sunken/60 p-4 text-xs text-ink-secondary leading-relaxed">
                  AI tools and segment-aligned translations become available once transcription completes.
                </div>
              ) : (
                <div className="space-y-4">
                  {aiAccess.loading ? (
                    <Skeleton className="h-24 w-full" />
                  ) : !aiAccess.unlocked ? (
                    <AiLockedState
                      compact
                      mode={aiAccess.mode}
                      reason={aiAccess.reason}
                      title="AI Notes & Summary locked"
                    />
                  ) : (
                    <Card variant="ai" padding="sm" className="space-y-2.5">
                      <Button
                        variant="ai"
                        leftIcon={Sparkles}
                        disabled={!hasTranscriptText}
                        onClick={() => setAiNotesModalOpen(true)}
                        className="w-full justify-start"
                      >
                        Generate AI Notes
                      </Button>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={ClipboardList}
                          disabled={!hasTranscriptText}
                          onClick={() => setAiSummaryModalOpen(true)}
                          className="justify-start"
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
                          className="justify-start"
                        >
                          Action Items
                        </Button>
                      </div>
                    </Card>
                  )}

                  <SegmentTranslationSection
                    selectedTargetLanguage={translationState.selectedTargetLanguage}
                    activeTranslation={translationState.activeTranslation}
                    isNotYetTranslated={translationState.isNotYetTranslated}
                    isLoadingCached={translationState.isLoadingCached}
                    isTranslating={translationState.isTranslating}
                    translationError={translationState.translationError}
                    displayMode={translationDisplayMode}
                    hasSegments={hasSegments}
                    exportingKey={exportingKey}
                    onSelectLanguage={translationState.selectTargetLanguage}
                    onTranslate={handleTranslateSegments}
                    onChangeDisplayMode={setTranslationDisplayMode}
                    onExportTranslated={handleExport}
                  />
                </div>
              )}
            </div>
          ) : null}

          {inspectorTab === 'details' ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="font-sans text-sm font-semibold text-ink">
                  Recording Details
                </h3>
                <p className="text-xs text-ink-secondary">
                  Audio metadata and transcription job telemetry.
                </p>
              </div>

              <dl className="divide-y divide-border/75 text-xs">
                {sourceMeta ? (
                  <div className="py-2.5 flex items-center justify-between gap-3">
                    <dt className="text-ink-muted">Source</dt>
                    <dd>
                      <Badge variant={sourceMeta.variant} dot>
                        {sourceMeta.label}
                      </Badge>
                    </dd>
                  </div>
                ) : null}
                {recording ? (
                  <>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">Created</dt>
                      <dd className="type-label text-ink text-right tabular-nums">
                        {formatDetailedDate(recording.created_at)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">Duration</dt>
                      <dd className="type-mono text-ink">
                        {formatDurationMs((recording.duration || 0) * 1000)}
                      </dd>
                    </div>
                  </>
                ) : null}
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-ink-muted">Language</dt>
                  <dd className="type-label text-ink text-right">
                    {displayLanguageCode
                      ? languageSummaryLabel
                      : 'Auto-detect on start'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-ink-muted">Speaker diarization</dt>
                  <dd className="type-label text-ink">
                    {transcription?.enable_diarization ? 'Enabled' : 'Disabled'}
                  </dd>
                </div>
                {status === 'completed' ? (
                  <>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">Segments</dt>
                      <dd className="type-label text-ink tabular-nums">
                        {segments.length}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-3">
                      <dt className="text-ink-muted">Words</dt>
                      <dd className="type-label text-ink tabular-nums">
                        {wordCount.toLocaleString()}
                      </dd>
                    </div>
                  </>
                ) : null}
              </dl>

              {onOpenRename || onOpenDelete ? (
                <div className="pt-2 border-t border-border flex flex-wrap items-center gap-2">
                  {onOpenRename ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={Pencil}
                      onClick={onOpenRename}
                    >
                      Rename
                    </Button>
                  ) : null}
                  {onOpenDelete ? (
                    <Button
                      variant="danger"
                      size="sm"
                      leftIcon={Trash2}
                      onClick={onOpenDelete}
                    >
                      Delete
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {inspectorTab === 'export' ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="font-sans text-sm font-semibold text-ink">
                  Export Transcript &amp; Subtitles
                </h3>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Download plain text transcripts or timecoded SRT and VTT subtitle files.
                </p>
              </div>

              {status !== 'completed' ? (
                <div className="rounded-xl border border-border bg-sunken/60 p-4 text-xs text-ink-secondary leading-relaxed">
                  Exports unlock after transcription finishes.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="type-eyebrow text-ink-muted">
                      Original transcript
                    </p>
                    <div
                      role="group"
                      aria-label="Export transcript format"
                      className="grid grid-cols-3 gap-2"
                    >
                      {[
                        { format: 'txt', label: 'TXT', requiresSegments: false },
                        { format: 'srt', label: 'SRT', requiresSegments: true },
                        { format: 'vtt', label: 'VTT', requiresSegments: true },
                      ].map((item) => {
                        const key = `original:${item.format}`;
                        const isDisabled =
                          !hasTranscriptText ||
                          (item.requiresSegments && !hasSegments) ||
                          (exportingKey !== null && exportingKey !== key);

                        return (
                          <Button
                            key={item.format}
                            variant="secondary"
                            size="sm"
                            leftIcon={Download}
                            loading={exportingKey === key}
                            disabled={isDisabled}
                            title={
                              item.requiresSegments && !hasSegments
                                ? `${item.label} export requires timestamped segments`
                                : `Download ${item.label}`
                            }
                            onClick={() => handleExport(item.format)}
                          >
                            {item.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  {translationState.selectedTargetLanguage ? (
                    <div className="space-y-2 pt-3 border-t border-border/75">
                      <p className="type-eyebrow text-sage">
                        Translated ({formatTranscriptLanguageLabel(translationState.selectedTargetLanguage)})
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {['txt', 'srt', 'vtt'].map((fmt) => {
                          const key = `${translationState.selectedTargetLanguage}:${fmt}`;
                          return (
                            <Button
                              key={fmt}
                              variant="secondary"
                              size="sm"
                              leftIcon={Download}
                              loading={exportingKey === key}
                              disabled={
                                !hasCompleteTranslation ||
                                (exportingKey !== null && exportingKey !== key)
                              }
                              title={
                                hasCompleteTranslation
                                  ? `Download translated ${fmt.toUpperCase()}`
                                  : 'Translate all segments in the AI tab first'
                              }
                              onClick={() =>
                                handleExport(
                                  fmt,
                                  translationState.selectedTargetLanguage
                                )
                              }
                            >
                              {fmt.toUpperCase()}
                            </Button>
                          );
                        })}
                      </div>
                      {!hasCompleteTranslation ? (
                        <p className="type-caption">
                          Complete segment translation in the AI tab to export translated files.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="type-caption pt-1">
                      Select a translation target in the AI tab to export translated TXT, SRT, or VTT subtitles.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </Card>
      </aside>

      {/* Modals kept mounted cleanly across tab switches */}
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
  );
}
