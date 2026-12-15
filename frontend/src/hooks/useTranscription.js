import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchTranscription,
  retryTranscription,
  startTranscription,
  updateTranscriptSegment,
} from '../api/transcriptions';

const POLL_INTERVAL_MS = 3000;
const MAX_CONSECUTIVE_NETWORK_FAILURES = 5;
const PENDING_WARNING_SECONDS = 60;

function isActiveStatus(status) {
  return status === 'pending' || status === 'processing';
}

function extractErrorMessage(err, fallback) {
  if (!err?.response) {
    return "Can't reach the server. Please check your connection and try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg;
  }
  return fallback;
}

function rebuildFullText(segments) {
  const ordered = [...segments].sort((a, b) => {
    if (a.start_sec !== b.start_sec) return a.start_sec - b.start_sec;
    return a.id - b.id;
  });
  return ordered
    .map((item) => (typeof item.text === 'string' ? item.text.trim() : ''))
    .filter(Boolean)
    .join(' ');
}

/**
 * Manages transcription fetching, starting, retrying, segment editing, and
 * resilient 3s polling for a single `recordingId`.
 *
 * Error propagation contract for callers:
 * - `start(languageOrOptions)`, `retry()`, and `editSegment(segmentId, text)` update
 *   relevant error state AND re-throw errors so callers can trigger toasts or
 *   inline feedback inside `try { ... } catch { ... }`.
 * - Exceptions: `401` is handled globally by the Axios interceptor (returns `null`
 *   without throwing), and `409` during `start()` triggers a sync fetch and
 *   returns `null` without throwing.
 */
export function useTranscription(recordingId) {
  const [transcription, setTranscription] = useState(null);
  const [isLoading, setIsLoading] = useState(Boolean(recordingId));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingSegmentId, setEditingSegmentId] = useState(null);
  const [isPolling, setIsPolling] = useState(false);
  const [pollingStoppedByErrors, setPollingStoppedByErrors] = useState(false);
  const [recordingNotFound, setRecordingNotFound] = useState(false);
  const [error, setError] = useState('');
  const [consecutiveFailures, setConsecutiveFailures] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const lifecycleIdRef = useRef(0);
  const pollTimerRef = useRef(null);
  const elapsedTimerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const inFlightRef = useRef(false);
  const isSubmittingRef = useRef(false);
  const editingSegmentIdRef = useRef(null);
  const consecutiveFailuresRef = useRef(0);
  const statusRef = useRef(null);
  const stateAnchorKeyRef = useRef('');
  const stateStartedAtRef = useRef(Date.now());

  const status = transcription?.status ?? null;
  statusRef.current = status;

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const clearElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const abortActiveRequest = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightRef.current = false;
  }, []);

  const updateStateClock = useCallback((nextData) => {
    if (!nextData || !isActiveStatus(nextData.status)) {
      stateAnchorKeyRef.current = '';
      setElapsedSeconds(0);
      return;
    }

    const anchorKey = `${nextData.id}:${nextData.status}:${nextData.retry_count ?? 0}`;
    if (stateAnchorKeyRef.current !== anchorKey) {
      stateAnchorKeyRef.current = anchorKey;

      if (
        nextData.status === 'pending' &&
        (nextData.retry_count ?? 0) === 0 &&
        nextData.created_at
      ) {
        const createdMs = new Date(nextData.created_at).getTime();
        stateStartedAtRef.current = Number.isNaN(createdMs)
          ? Date.now()
          : Math.min(Date.now(), createdMs);
      } else {
        stateStartedAtRef.current = Date.now();
      }

      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - stateStartedAtRef.current) / 1000))
      );
    }
  }, []);

  const scheduleNextPoll = useCallback(
    (lifecycleId, pollFn) => {
      clearPollTimer();

      if (lifecycleId !== lifecycleIdRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        setIsPolling(false);
        return;
      }
      if (consecutiveFailuresRef.current >= MAX_CONSECUTIVE_NETWORK_FAILURES) {
        setIsPolling(false);
        return;
      }

      setIsPolling(true);
      pollTimerRef.current = window.setTimeout(() => {
        pollTimerRef.current = null;
        pollFn(lifecycleId, { isPoll: true });
      }, POLL_INTERVAL_MS);
    },
    [clearPollTimer]
  );

  const performFetch = useCallback(
    async (lifecycleId, { isPoll = false } = {}) => {
      if (!recordingId) return;
      if (lifecycleId !== lifecycleIdRef.current) return;
      if (inFlightRef.current) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightRef.current = true;

      if (!isPoll) {
        setIsLoading(true);
        setError('');
      }

      try {
        const data = await fetchTranscription(recordingId, {
          signal: controller.signal,
        });

        if (lifecycleId !== lifecycleIdRef.current) return;

        consecutiveFailuresRef.current = 0;
        setConsecutiveFailures(0);
        setPollingStoppedByErrors(false);
        setRecordingNotFound(false);
        setError('');
        setTranscription(data);
        updateStateClock(data);

        if (isActiveStatus(data?.status)) {
          scheduleNextPoll(lifecycleId, performFetch);
        } else {
          clearPollTimer();
          setIsPolling(false);
        }
      } catch (err) {
        if (controller.signal.aborted || lifecycleId !== lifecycleIdRef.current) {
          return;
        }

        const httpStatus = err?.response?.status;
        if (httpStatus === 401) {
          clearPollTimer();
          setIsPolling(false);
          return;
        }

        if (httpStatus === 404) {
          const detail = err.response?.data?.detail;
          clearPollTimer();
          setIsPolling(false);
          consecutiveFailuresRef.current = 0;
          setConsecutiveFailures(0);
          setPollingStoppedByErrors(false);
          setTranscription(null);
          updateStateClock(null);

          if (detail === 'Recording not found.') {
            setRecordingNotFound(true);
            setError('Recording not found.');
          } else {
            setRecordingNotFound(false);
            setError('');
          }
          return;
        }

        if (isPoll) {
          const isNetworkFailure = !err?.response;

          if (isNetworkFailure) {
            const nextFailures = consecutiveFailuresRef.current + 1;
            consecutiveFailuresRef.current = nextFailures;
            setConsecutiveFailures(nextFailures);

            if (nextFailures >= MAX_CONSECUTIVE_NETWORK_FAILURES) {
              clearPollTimer();
              setIsPolling(false);
              setPollingStoppedByErrors(true);
              setError(
                'Lost network connection while checking transcription status. Click Refresh to try again.'
              );
            } else {
              scheduleNextPoll(lifecycleId, performFetch);
            }
          } else {
            clearPollTimer();
            setIsPolling(false);
            setPollingStoppedByErrors(true);
            setError(
              extractErrorMessage(
                err,
                `Server returned HTTP ${httpStatus} while checking transcription status. Click Refresh to try again.`
              )
            );
          }
        } else {
          setError(
            extractErrorMessage(err, 'Unable to load transcription right now.')
          );
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          inFlightRef.current = false;
        }
        if (lifecycleId === lifecycleIdRef.current && !isPoll) {
          setIsLoading(false);
        }
      }
    },
    [recordingId, clearPollTimer, scheduleNextPoll, updateStateClock]
  );

  // Initialize / reset whenever recordingId changes and clean up on unmount
  useEffect(() => {
    lifecycleIdRef.current += 1;
    const currentLifecycle = lifecycleIdRef.current;

    clearPollTimer();
    clearElapsedTimer();
    abortActiveRequest();

    consecutiveFailuresRef.current = 0;
    isSubmittingRef.current = false;
    editingSegmentIdRef.current = null;
    stateAnchorKeyRef.current = '';
    setConsecutiveFailures(0);
    setPollingStoppedByErrors(false);
    setRecordingNotFound(false);
    setTranscription(null);
    setError('');
    setElapsedSeconds(0);
    setIsPolling(false);
    setIsSubmitting(false);
    setEditingSegmentId(null);

    if (!recordingId) {
      setIsLoading(false);
      return undefined;
    }

    performFetch(currentLifecycle, { isPoll: false });

    return () => {
      lifecycleIdRef.current += 1;
      isSubmittingRef.current = false;
      editingSegmentIdRef.current = null;
      clearPollTimer();
      clearElapsedTimer();
      abortActiveRequest();
    };
  }, [recordingId, performFetch, clearPollTimer, clearElapsedTimer, abortActiveRequest]);

  // Pause polling when browser tab is hidden; resume cleanly when visible again
  useEffect(() => {
    if (typeof document === 'undefined' || !recordingId) return undefined;

    const handleVisibilityChange = () => {
      const currentLifecycle = lifecycleIdRef.current;
      if (document.hidden) {
        clearPollTimer();
        setIsPolling(false);
        return;
      }

      if (
        isActiveStatus(statusRef.current) &&
        consecutiveFailuresRef.current < MAX_CONSECUTIVE_NETWORK_FAILURES
      ) {
        performFetch(currentLifecycle, { isPoll: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [recordingId, clearPollTimer, performFetch]);

  // Tick elapsed seconds while transcription is pending or processing
  useEffect(() => {
    clearElapsedTimer();
    if (!isActiveStatus(status)) return undefined;

    elapsedTimerRef.current = window.setInterval(() => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - stateStartedAtRef.current) / 1000))
      );
    }, 1000);

    return () => clearElapsedTimer();
  }, [status, clearElapsedTimer]);

  const start = useCallback(
    async (languageOrOptions = null) => {
      if (!recordingId || isSubmittingRef.current) return null;

      const currentLifecycle = lifecycleIdRef.current;
      isSubmittingRef.current = true;
      clearPollTimer();
      abortActiveRequest();

      setIsSubmitting(true);
      setError('');
      setPollingStoppedByErrors(false);
      consecutiveFailuresRef.current = 0;
      setConsecutiveFailures(0);

      try {
        const created = await startTranscription(recordingId, languageOrOptions);
        if (currentLifecycle !== lifecycleIdRef.current) return null;

        setTranscription(created);
        updateStateClock(created);

        if (isActiveStatus(created?.status)) {
          scheduleNextPoll(currentLifecycle, performFetch);
        }
        return created;
      } catch (err) {
        if (currentLifecycle !== lifecycleIdRef.current) return null;
        if (err?.response?.status === 401) return null;

        if (err?.response?.status === 409) {
          await performFetch(currentLifecycle, { isPoll: false });
          return null;
        }

        const message = extractErrorMessage(
          err,
          'Unable to start transcription. Please try again.'
        );
        setError(message);
        throw err;
      } finally {
        isSubmittingRef.current = false;
        if (currentLifecycle === lifecycleIdRef.current) {
          setIsSubmitting(false);
        }
      }
    },
    [
      recordingId,
      clearPollTimer,
      abortActiveRequest,
      updateStateClock,
      scheduleNextPoll,
      performFetch,
    ]
  );

  const retry = useCallback(async () => {
    if (!recordingId || isSubmittingRef.current) return null;

    const currentLifecycle = lifecycleIdRef.current;
    isSubmittingRef.current = true;
    clearPollTimer();
    abortActiveRequest();

    setIsSubmitting(true);
    setError('');
    setPollingStoppedByErrors(false);
    consecutiveFailuresRef.current = 0;
    setConsecutiveFailures(0);

    try {
      const updated = await retryTranscription(recordingId);
      if (currentLifecycle !== lifecycleIdRef.current) return null;

      setTranscription(updated);
      updateStateClock(updated);

      if (isActiveStatus(updated?.status)) {
        scheduleNextPoll(currentLifecycle, performFetch);
      }
      return updated;
    } catch (err) {
      if (currentLifecycle !== lifecycleIdRef.current) return null;
      if (err?.response?.status === 401) return null;

      const message = extractErrorMessage(
        err,
        'Unable to retry transcription. Please try again.'
      );
      setError(message);
      throw err;
    } finally {
      isSubmittingRef.current = false;
      if (currentLifecycle === lifecycleIdRef.current) {
        setIsSubmitting(false);
      }
    }
  }, [
    recordingId,
    clearPollTimer,
    abortActiveRequest,
    updateStateClock,
    scheduleNextPoll,
    performFetch,
  ]);

  /**
   * Updates one transcript segment's text and syncs `full_text` locally.
   * Preserves `start_sec` and `end_sec`. Guarded against duplicate submissions.
   */
  const editSegment = useCallback(
    async (segmentId, nextText) => {
      if (!recordingId || editingSegmentIdRef.current !== null) return null;

      const currentLifecycle = lifecycleIdRef.current;
      editingSegmentIdRef.current = segmentId;
      setEditingSegmentId(segmentId);

      try {
        const updatedSegment = await updateTranscriptSegment(
          recordingId,
          segmentId,
          nextText
        );
        if (currentLifecycle !== lifecycleIdRef.current) return null;

        setTranscription((prev) => {
          if (!prev) return prev;
          const nextSegments = (prev.segments || []).map((seg) =>
            seg.id === segmentId
              ? {
                  ...seg,
                  text: updatedSegment.text,
                  start_sec: updatedSegment.start_sec ?? seg.start_sec,
                  end_sec: updatedSegment.end_sec ?? seg.end_sec,
                }
              : seg
          );
          return {
            ...prev,
            segments: nextSegments,
            full_text: rebuildFullText(nextSegments),
          };
        });

        return updatedSegment;
      } catch (err) {
        if (err?.response?.status === 401) return null;
        throw err;
      } finally {
        editingSegmentIdRef.current = null;
        if (currentLifecycle === lifecycleIdRef.current) {
          setEditingSegmentId(null);
        }
      }
    },
    [recordingId]
  );

  const refresh = useCallback(() => {
    if (!recordingId) return Promise.resolve();
    const currentLifecycle = lifecycleIdRef.current;

    clearPollTimer();
    abortActiveRequest();
    consecutiveFailuresRef.current = 0;
    setConsecutiveFailures(0);
    setPollingStoppedByErrors(false);
    setError('');

    return performFetch(currentLifecycle, { isPoll: false });
  }, [recordingId, clearPollTimer, abortActiveRequest, performFetch]);

  return {
    transcription,
    status,
    isLoading,
    isSubmitting,
    editingSegmentId,
    isPolling,
    pollingStoppedByErrors,
    recordingNotFound,
    error,
    consecutiveFailures,
    elapsedSeconds,
    isPendingTooLong:
      status === 'pending' && elapsedSeconds >= PENDING_WARNING_SECONDS,
    start,
    retry,
    editSegment,
    refresh,
  };
}
