import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AudioLines,
  LayoutGrid,
  List,
  Mic,
  RefreshCw,
  Search,
  Upload,
  UploadCloud,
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
import {
  retryTranscription,
  startTranscription,
} from '../api/transcriptions';
import RecordingCard from '../components/library/RecordingCard';
import UploadTray from '../components/library/UploadTray';
import TranscriptSearchResults from '../components/transcription/TranscriptSearchResults';
import Button from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Input, { Select } from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import { SkeletonCard, SkeletonRow } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import Tooltip from '../components/ui/Tooltip';
import { useDebounce } from '../hooks/useDebounce';
import { useInlineAudioPlayer } from '../hooks/useInlineAudioPlayer';

const ACCEPTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.webm'];
const ACTIVE_JOB_POLL_MS = 5000;

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'recorded', label: 'Recorded' },
  { value: 'uploaded', label: 'Uploaded' },
  { value: 'tts', label: 'Generated' },
  { value: 'ready', label: 'Ready' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'longest', label: 'Longest first' },
  { value: 'title', label: 'Title A–Z' },
];

function hasAllowedExtension(filename = '') {
  const lower = filename.toLowerCase();
  return ACCEPTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function parsePositiveInt(raw, fallback, max = Infinity) {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= max) return num;
  return fallback;
}

function isJobActive(status) {
  return status === 'pending' || status === 'processing';
}

function normalizeRecordingItem(item) {
  return {
    ...item,
    transcription_status: item?.transcription_status ?? null,
    transcription_language: item?.transcription_language ?? null,
    enable_diarization: item?.enable_diarization ?? null,
    transcript_preview: item?.transcript_preview ?? null,
  };
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  return fallback;
}

export default function AudioLibrary() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const fileInputRef = useRef(null);
  const player = useInlineAudioPlayer();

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
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [sourceFilter, setSourceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [viewMode, setViewMode] = useState('grid');

  const [uploadItems, setUploadItems] = useState([]);
  const [isDraggingPage, setIsDraggingPage] = useState(false);
  const dragDepthRef = useRef(0);
  const uploadControllersRef = useRef(new Map());
  const isMountedRef = useRef(true);

  const [actionLoadingIds, setActionLoadingIds] = useState({});
  const actionInFlightRef = useRef(new Set());

  const pollTimerRef = useRef(null);
  const pollAbortRef = useRef(null);
  const pollInFlightRef = useRef(false);

  const [recordingToRename, setRecordingToRename] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [recordingToDelete, setRecordingToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    const controllers = uploadControllersRef.current;

    return () => {
      isMountedRef.current = false;
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
        pollAbortRef.current = null;
      }
    };
  }, []);

  const loadRecordings = useCallback(async (signal, { silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    } else {
      setIsRefreshing(true);
    }

    try {
      const data = await fetchRecordings({ signal });
      if (!signal?.aborted && isMountedRef.current) {
        setRecordings(data.map(normalizeRecordingItem));
      }
    } catch (err) {
      if (signal?.aborted || !isMountedRef.current) return;
      if (err?.response?.status === 401) return;

      if (!silent) {
        setError(
          extractApiError(
            err,
            'Unable to load your audio library right now.'
          )
        );
      }
    } finally {
      if (!signal?.aborted && isMountedRef.current) {
        if (!silent) {
          setLoading(false);
        }
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadRecordings(controller.signal);
    return () => controller.abort();
  }, [loadRecordings]);

  const hasActiveJobs = useMemo(
    () =>
      recordings.some((rec) => isJobActive(rec.transcription_status)),
    [recordings]
  );

  // Conditional 5-second background polling ONLY while active transcription jobs exist
  useEffect(() => {
    const clearPollSchedule = () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
        pollAbortRef.current = null;
      }
      pollInFlightRef.current = false;
    };

    if (loading || !hasActiveJobs) {
      clearPollSchedule();
      return undefined;
    }

    let cancelled = false;

    const runPoll = async () => {
      if (
        cancelled ||
        !isMountedRef.current ||
        (typeof document !== 'undefined' && document.hidden) ||
        pollInFlightRef.current
      ) {
        return;
      }

      pollInFlightRef.current = true;
      const controller = new AbortController();
      pollAbortRef.current = controller;

      try {
        const data = await fetchRecordings({ signal: controller.signal });
        if (!cancelled && !controller.signal.aborted && isMountedRef.current) {
          setRecordings(data.map(normalizeRecordingItem));
        }
      } catch {
        // Silently preserve library state on transient poll errors
      } finally {
        if (pollAbortRef.current === controller) {
          pollAbortRef.current = null;
        }
        pollInFlightRef.current = false;
        if (
          !cancelled &&
          isMountedRef.current &&
          !(typeof document !== 'undefined' && document.hidden)
        ) {
          pollTimerRef.current = window.setTimeout(runPoll, ACTIVE_JOB_POLL_MS);
        }
      }
    };

    const scheduleNext = () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      pollTimerRef.current = window.setTimeout(runPoll, ACTIVE_JOB_POLL_MS);
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        clearPollSchedule();
      } else if (!cancelled && isMountedRef.current) {
        runPoll();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearPollSchedule();
    };
  }, [loading, hasActiveJobs]);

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

  const startSingleFileUpload = useCallback(
    async (uploadId, file) => {
      const existingCtrl = uploadControllersRef.current.get(uploadId);
      if (existingCtrl) {
        existingCtrl.abort();
      }

      const controller = new AbortController();
      uploadControllersRef.current.set(uploadId, controller);

      setUploadItems((prev) =>
        prev.map((item) =>
          item.id === uploadId
            ? { ...item, status: 'uploading', progress: 0, error: '' }
            : item
        )
      );

      try {
        const created = await uploadRecording(file, {
          signal: controller.signal,
          onUploadProgress: (progressEvent) => {
            if (!isMountedRef.current || controller.signal.aborted) return;
            if (progressEvent.total) {
              const pct = Math.min(
                100,
                Math.round((progressEvent.loaded / progressEvent.total) * 100)
              );
              setUploadItems((prev) =>
                prev.map((item) =>
                  item.id === uploadId ? { ...item, progress: pct } : item
                )
              );
            }
          },
        });

        if (!isMountedRef.current || controller.signal.aborted) return;

        const normalized = normalizeRecordingItem(created);
        setRecordings((prev) => [
          normalized,
          ...prev.filter((rec) => rec.id !== normalized.id),
        ]);
        setUploadItems((prev) =>
          prev.map((item) =>
            item.id === uploadId
              ? {
                  ...item,
                  status: 'completed',
                  progress: 100,
                  error: '',
                  recording: normalized,
                }
              : item
          )
        );
        showToast({
          title: 'Audio uploaded',
          message: `'${normalized.title}' was added to your library.`,
          variant: 'success',
        });
      } catch (err) {
        if (!isMountedRef.current) return;

        const wasCanceled =
          controller.signal.aborted ||
          err?.code === 'ERR_CANCELED' ||
          err?.name === 'CanceledError';

        if (wasCanceled) {
          setUploadItems((prev) =>
            prev.map((item) =>
              item.id === uploadId
                ? { ...item, status: 'canceled', progress: 0, error: '' }
                : item
            )
          );
          return;
        }

        if (err?.response?.status === 401) return;

        const message = extractApiError(err, 'Unable to upload recording.');
        setUploadItems((prev) =>
          prev.map((item) =>
            item.id === uploadId
              ? { ...item, status: 'error', error: message }
              : item
          )
        );
        showToast({
          title: 'Upload failed',
          message,
          variant: 'error',
        });
      } finally {
        if (uploadControllersRef.current.get(uploadId) === controller) {
          uploadControllersRef.current.delete(uploadId);
        }
      }
    },
    [showToast]
  );

  const enqueueFilesForUpload = useCallback(
    (fileList) => {
      const files = Array.from(fileList || []).filter(Boolean);
      if (files.length === 0) return;

      const validEntries = [];
      const invalidEntries = [];

      files.forEach((file) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (!hasAllowedExtension(file.name)) {
          invalidEntries.push({
            id,
            file,
            title: file.name,
            sizeBytes: file.size || 0,
            status: 'error',
            progress: 0,
            error: 'Unsupported format. Use MP3, WAV, M4A, or WebM.',
          });
        } else {
          validEntries.push({
            id,
            file,
            title: file.name,
            sizeBytes: file.size || 0,
            status: 'uploading',
            progress: 0,
            error: '',
          });
        }
      });

      setUploadItems((prev) => [...validEntries, ...invalidEntries, ...prev]);

      if (invalidEntries.length > 0) {
        showToast({
          title: 'Unsupported audio format',
          message: 'Only MP3, WAV, M4A, and WebM files can be uploaded.',
          variant: 'error',
        });
      }

      validEntries.forEach((entry) => {
        startSingleFileUpload(entry.id, entry.file);
      });
    },
    [showToast, startSingleFileUpload]
  );

  const handleFileSelected = (event) => {
    const files = event.target.files;
    if (files?.length) {
      enqueueFilesForUpload(files);
    }
    event.target.value = '';
  };

  const handleCancelUpload = (uploadId) => {
    const controller = uploadControllersRef.current.get(uploadId);
    if (controller) {
      controller.abort();
    }
  };

  const handleRetryUpload = (uploadId) => {
    const target = uploadItems.find((item) => item.id === uploadId);
    if (!target?.file) return;
    if (!hasAllowedExtension(target.file.name)) {
      showToast({
        title: 'Unsupported audio format',
        message: 'Only MP3, WAV, M4A, and WebM files can be uploaded.',
        variant: 'error',
      });
      return;
    }
    startSingleFileUpload(uploadId, target.file);
  };

  const handleDismissUpload = (uploadId) => {
    setUploadItems((prev) => prev.filter((item) => item.id !== uploadId));
  };

  const handleClearCompletedUploads = () => {
    setUploadItems((prev) =>
      prev.filter((item) => item.status !== 'completed')
    );
  };

  // Page-wide drag-and-drop overlay handlers (file drags only)
  const isFileDragEvent = (event) => {
    const types = event.dataTransfer?.types;
    if (!types) return false;
    return Array.from(types).includes('Files');
  };

  const handlePageDragEnter = (event) => {
    if (!isFileDragEvent(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingPage(true);
  };

  const handlePageDragOver = (event) => {
    if (!isFileDragEvent(event)) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    if (!isDraggingPage) {
      setIsDraggingPage(true);
    }
  };

  const handlePageDragLeave = (event) => {
    if (!isFileDragEvent(event)) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingPage(false);
    }
  };

  const handlePageDrop = (event) => {
    if (!isFileDragEvent(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingPage(false);
    if (event.dataTransfer?.files?.length) {
      enqueueFilesForUpload(event.dataTransfer.files);
    }
  };

  const handleStartCardTranscription = async (recording) => {
    if (!recording?.id || actionInFlightRef.current.has(recording.id)) return;

    const previousSnapshot = { ...recording };
    actionInFlightRef.current.add(recording.id);
    setActionLoadingIds((prev) => ({ ...prev, [recording.id]: true }));

    try {
      const updatedJob = await startTranscription(recording.id, {
        language: null,
        enableDiarization: false,
      });

      if (!isMountedRef.current) return;

      setRecordings((prev) =>
        prev.map((item) =>
          item.id === recording.id
            ? {
                ...item,
                transcription_status: updatedJob?.status || 'pending',
                transcription_language:
                  updatedJob?.language || updatedJob?.requested_language || null,
                enable_diarization: Boolean(updatedJob?.enable_diarization),
              }
            : item
        )
      );

      showToast({
        title: 'Transcription queued',
        message: `'${recording.title}' is queued with automatic language detection.`,
        variant: 'success',
        action: {
          label: 'Open',
          onClick: () => navigate(`/recordings/${recording.id}`),
        },
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err?.response?.status === 401) return;

      // Restore previous snapshot on failure
      setRecordings((prev) =>
        prev.map((item) => (item.id === recording.id ? previousSnapshot : item))
      );

      if (err?.response?.status === 409) {
        loadRecordings(undefined, { silent: true });
      }

      showToast({
        title: 'Could not start transcription',
        message: extractApiError(err, 'Unable to start transcription right now.'),
        variant: 'error',
      });
    } finally {
      actionInFlightRef.current.delete(recording.id);
      if (isMountedRef.current) {
        setActionLoadingIds((prev) => {
          const next = { ...prev };
          delete next[recording.id];
          return next;
        });
      }
    }
  };

  const handleRetryCardTranscription = async (recording) => {
    if (!recording?.id || actionInFlightRef.current.has(recording.id)) return;

    const previousSnapshot = { ...recording };
    actionInFlightRef.current.add(recording.id);
    setActionLoadingIds((prev) => ({ ...prev, [recording.id]: true }));

    try {
      const updatedJob = await retryTranscription(recording.id);

      if (!isMountedRef.current) return;

      setRecordings((prev) =>
        prev.map((item) =>
          item.id === recording.id
            ? {
                ...item,
                transcription_status: updatedJob?.status || 'pending',
                transcription_language:
                  updatedJob?.language || updatedJob?.requested_language || null,
                enable_diarization: Boolean(updatedJob?.enable_diarization),
                transcript_preview: null,
              }
            : item
        )
      );

      showToast({
        title: 'Retry queued',
        message: `Retrying transcription for '${recording.title}'.`,
        variant: 'success',
        action: {
          label: 'Open',
          onClick: () => navigate(`/recordings/${recording.id}`),
        },
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err?.response?.status === 401) return;

      // Restore exact prior card state on retry failure
      setRecordings((prev) =>
        prev.map((item) => (item.id === recording.id ? previousSnapshot : item))
      );

      showToast({
        title: 'Retry failed',
        message: extractApiError(err, 'Could not retry transcription.'),
        variant: 'error',
      });
    } finally {
      actionInFlightRef.current.delete(recording.id);
      if (isMountedRef.current) {
        setActionLoadingIds((prev) => {
          const next = { ...prev };
          delete next[recording.id];
          return next;
        });
      }
    }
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
        prev.map((item) =>
          item.id === updated.id ? { ...item, ...updated } : item
        )
      );
      setRecordingToRename(null);
      showToast({
        title: 'Recording renamed',
        message: `Updated title to '${updated.title}'.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      setRenameError(extractApiError(err, 'Could not rename recording.'));
    } finally {
      setIsRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!recordingToDelete || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteRecording(recordingToDelete.id);
      player.stopRecording(recordingToDelete.id);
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

  const filterCounts = useMemo(() => {
    const counts = {
      all: recordings.length,
      recorded: 0,
      uploaded: 0,
      tts: 0,
      ready: 0,
    };
    for (const rec of recordings) {
      if (rec.source === 'recorded') counts.recorded += 1;
      else if (rec.source === 'uploaded') counts.uploaded += 1;
      else if (rec.source === 'tts') counts.tts += 1;
      if (rec.transcription_status === 'completed') counts.ready += 1;
    }
    return counts;
  }, [recordings]);

  const filteredAndSortedRecordings = useMemo(() => {
    const filtered = recordings.filter((rec) => {
      if (sourceFilter === 'all') return true;
      if (sourceFilter === 'ready') return rec.transcription_status === 'completed';
      return rec.source === sourceFilter;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      }
      if (sortBy === 'longest') {
        return (b.duration || 0) - (a.duration || 0);
      }
      if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '', undefined, {
          sensitivity: 'base',
        });
      }
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
    return sorted;
  }, [recordings, sourceFilter, sortBy]);

  return (
    <div
      className="relative space-y-5"
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
    >
      {/* Page-wide drag-and-drop overlay */}
      {isDraggingPage ? (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 bg-scrim backdrop-blur-[2px] flex items-center justify-center p-6 pointer-events-none animate-studio-fade"
        >
          <div className="w-full max-w-md rounded-[20px] border-2 border-dashed border-accent bg-surface p-8 text-center shadow-[var(--shadow-overlay)] space-y-3">
            <div className="mx-auto w-12 h-12 rounded-xl bg-accent-soft border border-accent/25 text-accent flex items-center justify-center">
              <UploadCloud size={24} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 className="font-sans text-xl font-semibold text-ink">
              Drop audio files to upload
            </h2>
            <p className="text-sm text-ink-secondary">
              Release to add MP3, WAV, M4A, or WebM files to your Audio Library.
            </p>
          </div>
        </div>
      ) : null}

      <header className="border-b border-border pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="type-eyebrow text-ink-muted">
              Audio Studio
            </p>
            {!loading && !error ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-border bg-sunken text-ink-secondary type-count-badge">
                {recordings.length}{' '}
                {recordings.length === 1 ? 'recording' : 'recordings'}
              </span>
            ) : null}
            {hasActiveJobs ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-accent/25 bg-accent-soft type-pill text-accent-hover">
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-accent motion-safe:animate-pulse"
                />
                <span>Live updates</span>
              </span>
            ) : null}
          </div>
          <h1 className="type-page-title text-ink">
            Audio Library
          </h1>
          <p className="type-body-sm text-ink-secondary">
            Upload audio, play previews inline, and track or start transcriptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".mp3,.wav,.m4a,.webm,audio/*"
            onChange={handleFileSelected}
            className="sr-only"
            aria-label="Upload audio files"
          />
          <Tooltip content="Refresh recordings">
            <Button
              type="button"
              variant="secondary"
              size="md"
              leftIcon={RefreshCw}
              loading={isRefreshing}
              disabled={loading}
              aria-label="Refresh recordings"
              onClick={() => loadRecordings(undefined, { silent: true })}
            >
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </Tooltip>
          <Button
            variant="record"
            size="md"
            leftIcon={Mic}
            onClick={() => navigate('/record')}
          >
            Record
          </Button>
          <Button
            variant="primary"
            size="md"
            leftIcon={Upload}
            onClick={() => fileInputRef.current?.click()}
          >
            Upload Audio
          </Button>
        </div>
      </header>

      {/* Multi-file upload tray */}
      <UploadTray
        items={uploadItems}
        onCancelItem={handleCancelUpload}
        onRetryItem={handleRetryUpload}
        onDismissItem={handleDismissUpload}
        onClearCompleted={handleClearCompletedUploads}
      />

      {/* Streamlined sticky search + filter + sort + layout bar */}
      <div className="sticky top-16 z-20 rounded-[16px] border border-border bg-surface p-3.5 sm:p-4 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                  <Tooltip content="Clear search">
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear transcript search"
                      className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
                    >
                      <X size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </Tooltip>
                ) : null
              }
            />
          </div>

          {!isSearchActive ? (
            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
              <div className="w-44">
                <Select
                  aria-label="Sort recordings"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div
                role="group"
                aria-label="Library layout view"
                className="inline-flex items-center p-1 bg-surface border border-border rounded-xl gap-1"
              >
                <Tooltip content="Grid view">
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={[
                      'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
                      viewMode === 'grid'
                        ? 'bg-sunken text-ink border border-border'
                        : 'text-ink-muted hover:text-ink border border-transparent',
                    ].join(' ')}
                  >
                    <LayoutGrid size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </Tooltip>
                <Tooltip content="List view">
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={[
                      'p-1.5 rounded-lg transition-[color,background-color] duration-150 ease-in-out cursor-pointer',
                      viewMode === 'list'
                        ? 'bg-sunken text-ink border border-border'
                        : 'text-ink-muted hover:text-ink border border-transparent',
                    ].join(' ')}
                  >
                    <List size={18} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </Tooltip>
              </div>
            </div>
          ) : null}
        </div>

        {!isSearchActive ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div
              role="group"
              aria-label="Filter recordings"
              className="flex flex-wrap items-center gap-1.5"
            >
              {FILTER_OPTIONS.map((filter) => {
                const isSelected = sourceFilter === filter.value;
                return (
                  <button
                    key={filter.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSourceFilter(filter.value)}
                    className={[
                      'inline-flex items-center gap-1.5 px-2.5 py-1 min-h-8 rounded-lg border type-pill transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                      isSelected
                        ? 'bg-accent-soft border-accent/50 text-accent-hover'
                        : 'bg-surface border-border text-ink-secondary hover:text-ink hover:border-ink-muted/60',
                    ].join(' ')}
                  >
                    <span>{filter.label}</span>
                    <span className="type-count-badge opacity-75">
                      {filterCounts[filter.value]}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="hidden sm:inline text-xs text-ink-muted">
              Drag &amp; drop MP3, WAV, M4A, or WebM anywhere
            </span>
          </div>
        ) : null}
      </div>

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
        viewMode === 'list' ? (
          <div
            aria-busy="true"
            aria-label="Loading audio library"
            className="bg-surface border border-border rounded-2xl divide-y divide-border overflow-hidden"
          >
            {[0, 1, 2, 3].map((idx) => (
              <SkeletonRow key={idx} />
            ))}
          </div>
        ) : (
          <div
            aria-busy="true"
            aria-label="Loading audio library"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {[0, 1, 2].map((idx) => (
              <SkeletonCard key={idx} />
            ))}
          </div>
        )
      ) : error ? (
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
          description="Record in your browser or drag and drop an MP3, WAV, M4A, or WebM audio file to listen and transcribe it."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                leftIcon={Upload}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Audio
              </Button>
              <Button
                variant="record"
                leftIcon={Mic}
                onClick={() => navigate('/record')}
              >
                Record Audio
              </Button>
            </div>
          }
        />
      ) : filteredAndSortedRecordings.length === 0 ? (
        <EmptyState
          compact
          firstRun={false}
          icon={AudioLines}
          title={`No ${FILTER_OPTIONS.find((f) => f.value === sourceFilter)?.label.toLowerCase() || ''} recordings`}
          description="Try selecting a different filter above or clear your filter to see all recordings."
          action={
            <Button
              variant="secondary"
              onClick={() => setSourceFilter('all')}
            >
              Show all recordings
            </Button>
          }
        />
      ) : (
        <div
          className={
            viewMode === 'list'
              ? 'space-y-2.5'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch'
          }
        >
          {filteredAndSortedRecordings.map((recording) => (
            <RecordingCard
              key={recording.id}
              recording={recording}
              viewMode={viewMode}
              player={player}
              isActionLoading={Boolean(actionLoadingIds[recording.id])}
              onTogglePlay={player.togglePlay}
              onSeek={player.seekTo}
              onStartTranscription={handleStartCardTranscription}
              onRetryTranscription={handleRetryCardTranscription}
              onRequestRename={openRenameModal}
              onRequestDelete={setRecordingToDelete}
            />
          ))}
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

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(recordingToDelete)}
        onClose={() => setRecordingToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete '${recordingToDelete?.title || 'recording'}'?`}
        description="This action is permanent and removes both the audio file and any saved transcription."
        cancelLabel="Cancel"
        confirmLabel="Delete Recording"
        confirmVariant="danger"
        isConfirming={isDeleting}
      />
    </div>
  );
}
