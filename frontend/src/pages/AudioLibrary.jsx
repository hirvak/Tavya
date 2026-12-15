import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  Mic,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteRecording,
  fetchRecordings,
  renameRecording,
  uploadRecording,
} from '../api/recordings';
import {
  DEFAULT_SEARCH_PAGE_SIZE,
  MAX_SEARCH_QUERY_LENGTH,
  searchTranscriptSegments,
} from '../api/search';
import TranscriptSearchResults from '../components/transcription/TranscriptSearchResults';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Input from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { SkeletonCard } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useDebounce } from '../hooks/useDebounce';
import { formatDurationMs, getRecordingSourceMeta } from '../lib/audio';
import { formatNoteDate } from '../lib/formatDate';

const ACCEPTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.webm'];

function hasAllowedExtension(filename = '') {
  const lower = filename.toLowerCase();
  return ACCEPTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function parsePositiveInt(raw, fallback, max = Infinity) {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= max) return num;
  return fallback;
}

export default function AudioLibrary() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const fileInputRef = useRef(null);

  const urlQuery = searchParams.get('q') || '';
  const urlPage = parsePositiveInt(searchParams.get('page'), 1);
  const urlPageSize = parsePositiveInt(
    searchParams.get('page_size'),
    DEFAULT_SEARCH_PAGE_SIZE,
    100
  );

  const [searchInput, setSearchInput] = useState(urlQuery);
  const debouncedSearch = useDebounce(searchInput, 350);
  const prevUrlQueryRef = useRef(urlQuery);
  const prevDebouncedRef = useRef(debouncedSearch.trim());

  const [searchResults, setSearchResults] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [recordings, setRecordings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [recordingToRename, setRecordingToRename] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [recordingToDelete, setRecordingToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadRecordings = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchRecordings({ signal });
      if (!signal?.aborted) {
        setRecordings(data);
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
            : 'Unable to load your audio library right now.'
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadRecordings(controller.signal);
    return () => controller.abort();
  }, [loadRecordings]);

  // Sync local input when URL query changes externally (e.g., Back/Forward)
  useEffect(() => {
    if (urlQuery !== prevUrlQueryRef.current) {
      prevUrlQueryRef.current = urlQuery;
      setSearchInput(urlQuery);
    }
  }, [urlQuery]);

  // Sync URL query params when debounced search input changes (resetting to page 1)
  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed === prevDebouncedRef.current) return;
    prevDebouncedRef.current = trimmed;

    const currentUrlQ = (searchParams.get('q') || '').trim();
    if (trimmed === currentUrlQ) return;

    prevUrlQueryRef.current = trimmed;
    const next = new URLSearchParams(searchParams);
    if (trimmed) {
      next.set('q', trimmed);
      next.set('page', '1');
    } else {
      next.delete('q');
      next.delete('page');
      next.delete('page_size');
    }
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, searchParams, setSearchParams]);

  const trimmedSearch = urlQuery.trim();
  const isSearchActive = trimmedSearch.length > 0;

  const runTranscriptSearch = useCallback(
    async (signal) => {
      if (!trimmedSearch) {
        setSearchResults(null);
        setSearchLoading(false);
        setSearchError('');
        return;
      }

      setSearchLoading(true);
      setSearchError('');

      try {
        const data = await searchTranscriptSegments({
          q: trimmedSearch,
          page: urlPage,
          pageSize: urlPageSize,
          signal,
        });
        if (!signal?.aborted) {
          setSearchResults(data);
        }
      } catch (err) {
        if (signal?.aborted) return;
        if (err?.response?.status === 401) return;

        if (!err?.response) {
          setSearchError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setSearchError(
            typeof detail === 'string'
              ? detail
              : Array.isArray(detail) && detail[0]?.msg
              ? detail[0].msg
              : 'Unable to search transcripts right now.'
          );
        }
      } finally {
        if (!signal?.aborted) {
          setSearchLoading(false);
        }
      }
    },
    [trimmedSearch, urlPage, urlPageSize]
  );

  useEffect(() => {
    if (!trimmedSearch) {
      setSearchResults(null);
      setSearchLoading(false);
      setSearchError('');
      return undefined;
    }

    const controller = new AbortController();
    runTranscriptSearch(controller.signal);
    return () => controller.abort();
  }, [trimmedSearch, runTranscriptSearch]);

  const handleClearSearch = () => {
    setSearchInput('');
    prevDebouncedRef.current = '';
    prevUrlQueryRef.current = '';
    setSearchError('');
    setSearchResults(null);
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    next.delete('page');
    next.delete('page_size');
    setSearchParams(next, { replace: true });
  };

  const handlePageChange = (nextPage) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(Math.max(1, nextPage)));
    setSearchParams(next);
  };

  const handlePageSizeChange = (nextPageSize) => {
    const next = new URLSearchParams(searchParams);
    next.set('page_size', String(nextPageSize));
    next.set('page', '1');
    setSearchParams(next);
  };

  const processUploadFile = async (file) => {
    if (!file || isUploading) return;

    setUploadError('');

    if (!hasAllowedExtension(file.name)) {
      setUploadError('Unsupported audio format. Use MP3, WAV, M4A or WebM.');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      const created = await uploadRecording(file, {
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(
              Math.round((progressEvent.loaded / progressEvent.total) * 100)
            );
          }
        },
      });
      setRecordings((prev) => [created, ...prev]);
      showToast({
        title: 'Audio uploaded',
        message: `'${created.title}' was added to your library.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;

      const message = !err?.response
        ? "Can't reach the server, try again."
        : typeof err.response.data?.detail === 'string'
        ? err.response.data.detail
        : 'Unable to upload recording.';
      setUploadError(message);
      showToast({
        title: 'Upload failed',
        message,
        variant: 'error',
      });
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleFileSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    await processUploadFile(file);
  };

  const handleDropFile = async (event) => {
    event.preventDefault();
    setIsDraggingOver(false);
    if (isUploading) return;
    const file = event.dataTransfer?.files?.[0];
    await processUploadFile(file);
  };

  const openRenameModal = (recording) => {
    setRecordingToRename(recording);
    setRenameValue(recording.title || '');
    setRenameError('');
  };

  const handleConfirmRename = async (event) => {
    event.preventDefault();
    if (!recordingToRename || isRenaming) return;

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
      const updated = await renameRecording(recordingToRename.id, trimmed);
      setRecordings((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setRecordingToRename(null);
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
    if (!recordingToDelete || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteRecording(recordingToDelete.id);
      setRecordings((prev) =>
        prev.filter((item) => item.id !== recordingToDelete.id)
      );
      showToast({
        title: 'Recording deleted',
        message: `'${recordingToDelete.title}' was permanently removed.`,
        variant: 'success',
      });
      setRecordingToDelete(null);
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Could not delete recording',
        message: !err?.response
          ? "Can't reach the server, try again."
          : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-surface border border-border px-5 py-5 sm:px-7 sm:py-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink tracking-tight leading-tight">
              Audio Library
            </h1>
            {!loading && !error ? (
              <Badge variant="sage">
                {recordings.length}{' '}
                {recordings.length === 1 ? 'recording' : 'recordings'}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-ink-secondary">
            Upload audio files, search across transcripts, and manage your recordings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.webm,audio/*"
            onChange={handleFileSelected}
            className="sr-only"
            aria-label="Upload audio file"
          />
          <Button
            variant="secondary"
            leftIcon={Mic}
            disabled={isUploading}
            onClick={() => navigate('/record')}
          >
            Record Audio
          </Button>
          <Button
            variant="primary"
            leftIcon={Upload}
            loading={isUploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {isUploading
              ? uploadProgress > 0
                ? `Uploading ${uploadProgress}%`
                : 'Uploading...'
              : 'Upload Audio'}
          </Button>
        </div>
      </header>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isUploading) setIsDraggingOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            setIsDraggingOver(false);
          }
        }}
        onDrop={handleDropFile}
        className={[
          'rounded-2xl border border-dashed px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-[border-color,background-color] duration-150 ease-in-out',
          isDraggingOver
            ? 'border-accent bg-accent-soft/45'
            : 'border-border bg-sunken/55',
        ].join(' ')}
      >
        <div className="flex-1 min-w-0 max-w-xl">
          <Input
            type="search"
            aria-label="Search transcripts across recordings"
            placeholder="Search transcripts across all recordings (English, Hindi, Gujarati)..."
            leftIcon={Search}
            maxLength={MAX_SEARCH_QUERY_LENGTH}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            rightElement={
              searchInput ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear transcript search"
                  className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
                >
                  <X size={16} strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null
            }
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-ink-muted shrink-0">
          {isUploading ? (
            <div className="flex items-center gap-2.5 min-w-[180px]" aria-live="polite">
              <div className="flex-1 h-1.5 bg-surface border border-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent transition-[width] duration-150"
                  style={{ width: `${Math.max(6, uploadProgress)}%` }}
                />
              </div>
              <span className="font-mono tabular-nums text-ink">
                {uploadProgress}%
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 text-xs text-ink-secondary hover:text-accent transition-[color] cursor-pointer"
            >
              <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>
                Drop MP3, WAV, M4A, or WebM here, or{' '}
                <span className="underline underline-offset-2 font-medium">
                  browse
                </span>
              </span>
            </button>
          )}
        </div>
      </div>

      {uploadError ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-2xl p-4 flex items-start gap-3 shadow-[var(--shadow-card)]"
        >
          <AlertCircle
            size={18}
            strokeWidth={1.75}
            className="text-danger shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-sm text-danger">{uploadError}</p>
        </div>
      ) : null}

      {isSearchActive ? (
        <TranscriptSearchResults
          query={trimmedSearch}
          results={searchResults}
          loading={
            searchLoading ||
            (!searchError &&
              (!searchResults ||
                searchResults.page !== urlPage ||
                searchResults.page_size !== urlPageSize))
          }
          error={searchError}
          page={urlPage}
          pageSize={urlPageSize}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          onRetry={() => runTranscriptSearch()}
          onClearSearch={handleClearSearch}
        />
      ) : loading ? (
        <div
          aria-busy="true"
          aria-label="Loading audio library"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {[0, 1, 2].map((idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : error ? (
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
                Could not load audio library
              </h2>
              <p className="text-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            onClick={() => loadRecordings()}
          >
            Retry
          </Button>
        </div>
      ) : recordings.length === 0 ? (
        <EmptyState
          icon={AudioLines}
          title="No recordings uploaded yet"
          description="Record in your browser or upload an MP3, WAV, M4A, or WebM audio file to listen and transcribe it."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                leftIcon={Upload}
                loading={isUploading}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Audio
              </Button>
              <Button
                variant="secondary"
                leftIcon={Mic}
                disabled={isUploading}
                onClick={() => navigate('/record')}
              >
                Record Audio
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {recordings.map((recording) => {
            const durationLabel = formatDurationMs(
              Math.round((recording.duration || 0) * 1000)
            );
            const sourceMeta = getRecordingSourceMeta(recording.source);
            const isTts = recording.source === 'tts';

            return (
              <article
                key={recording.id}
                className="group bg-surface border border-border hover:border-ink-muted/75 rounded-2xl p-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] flex flex-col justify-between gap-4 transition-[border-color,box-shadow] duration-150 ease-in-out"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={[
                          'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                          isTts
                            ? 'bg-accent-soft border-accent/25 text-accent'
                            : 'bg-sage-soft border-sage-border text-sage',
                        ].join(' ')}
                        aria-hidden="true"
                      >
                        <AudioLines size={16} strokeWidth={1.75} />
                      </span>
                      <Link
                        to={`/recordings/${recording.id}`}
                        className="font-serif text-lg font-semibold text-ink hover:text-accent transition-[color] duration-150 ease-in-out line-clamp-2 leading-snug rounded"
                      >
                        {recording.title}
                      </Link>
                    </div>
                    <Badge variant={sourceMeta.variant} className="shrink-0">
                      {sourceMeta.label}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2.5 text-xs text-ink-muted pl-12">
                    <span className="font-mono tabular-nums px-2 py-0.5 rounded-md bg-sunken border border-border text-ink-secondary">
                      {durationLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatNoteDate(recording.created_at)}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2">
                  <Link
                    to={`/recordings/${recording.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out rounded"
                  >
                    <span>Open &amp; Transcribe</span>
                    <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                  </Link>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openRenameModal(recording)}
                      aria-label={`Rename ${recording.title}`}
                      title="Rename recording"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
                    >
                      <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecordingToDelete(recording)}
                      aria-label={`Delete ${recording.title}`}
                      title="Delete recording"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
                    >
                      <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      <Modal
        isOpen={Boolean(recordingToRename)}
        onClose={isRenaming ? undefined : () => setRecordingToRename(null)}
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
              onClick={() => setRecordingToRename(null)}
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

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(recordingToDelete)}
        onClose={isDeleting ? undefined : () => setRecordingToDelete(null)}
        title={`Delete '${recordingToDelete?.title || 'recording'}'?`}
        description="This action is permanent and removes both the audio file and any saved transcription."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setRecordingToDelete(null)}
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
