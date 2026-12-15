import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchTranscriptionTranslations,
  translateTranscriptionSegments,
} from '../api/transcriptions';

const EMPTY_CACHE_STATE = {
  byLang: {},
  notTranslatedByLang: {},
};

function isCanceledError(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError';
}

function extractTranslationErrorMessage(err, fallback) {
  if (!err?.response) {
    if (err?.code === 'ECONNABORTED') {
      return 'Translation request timed out. Please try again.';
    }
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

function hasNonEmptyText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Mirrors backend `PATCH /recordings/{id}/transcription/segments/{segment_id}`
 * invalidation across every cached target language in `prevState`:
 * clears only the edited segment(s)' cached translations while preserving all
 * unedited segments across all cached languages.
 */
function pruneSegmentsFromCacheState(prevState, editedTextById) {
  if (!editedTextById || editedTextById.size === 0) {
    return prevState;
  }

  let changed = false;
  const nextByLang = { ...prevState.byLang };
  const nextNotTranslated = { ...prevState.notTranslatedByLang };

  for (const [lang, payload] of Object.entries(prevState.byLang)) {
    const existingSegments = payload?.segments;
    if (!Array.isArray(existingSegments)) continue;

    const hasAffected = existingSegments.some((seg) =>
      editedTextById.has(seg.segment_id)
    );
    if (!hasAffected) continue;

    changed = true;
    const nextSegments = existingSegments.map((seg) => {
      if (!editedTextById.has(seg.segment_id)) {
        return seg;
      }
      const nextOriginal = editedTextById.get(seg.segment_id);
      return {
        ...seg,
        original_text:
          typeof nextOriginal === 'string' ? nextOriginal : seg.original_text,
        translated_text: null,
        source_language: null,
      };
    });

    const translatedParts = nextSegments
      .map((item) =>
        hasNonEmptyText(item.translated_text) ? item.translated_text.trim() : ''
      )
      .filter(Boolean);

    const nextTranslatedCount = translatedParts.length;
    if (nextTranslatedCount === 0) {
      delete nextByLang[lang];
      nextNotTranslated[lang] = true;
      continue;
    }

    const remainingSources = new Set(
      nextSegments
        .map((item) => item.source_language)
        .filter((val) => typeof val === 'string' && val.length > 0)
    );

    nextByLang[lang] = {
      ...payload,
      source_language:
        remainingSources.size === 1 ? Array.from(remainingSources)[0] : null,
      translated_text: translatedParts.join(' '),
      translated_segment_count: nextTranslatedCount,
      cached_segment_count: nextTranslatedCount,
      segments: nextSegments,
    };
  }

  return changed
    ? { byLang: nextByLang, notTranslatedByLang: nextNotTranslated }
    : prevState;
}

/**
 * Manages race-safe cached lookup, on-demand segment-aligned translation,
 * and segment-level cache invalidation for a completed transcription.
 */
export function useSegmentTranslations({
  recordingId,
  transcriptionId,
  status,
  segments = [],
}) {
  const [selectedTargetLanguage, setSelectedTargetLanguage] = useState('');
  const [cacheState, setCacheState] = useState(EMPTY_CACHE_STATE);
  const [errorByLang, setErrorByLang] = useState({});
  const [isLoadingCached, setIsLoadingCached] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);

  const abortRef = useRef(null);
  const lifecycleRef = useRef(0);
  const requestSeqRef = useRef(0);
  const selectedTargetLanguageRef = useRef('');
  const byLangRef = useRef(EMPTY_CACHE_STATE.byLang);
  const prevSegmentTextsRef = useRef(new Map());

  byLangRef.current = cacheState.byLang;

  const cancelPendingRequest = useCallback(() => {
    requestSeqRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  // Reset all cached translations on recording / transcription change or unmount
  useEffect(() => {
    lifecycleRef.current += 1;
    cancelPendingRequest();
    selectedTargetLanguageRef.current = '';
    prevSegmentTextsRef.current = new Map();

    setSelectedTargetLanguage('');
    setCacheState(EMPTY_CACHE_STATE);
    setErrorByLang({});
    setIsLoadingCached(false);
    setIsTranslating(false);

    return () => {
      lifecycleRef.current += 1;
      cancelPendingRequest();
    };
  }, [recordingId, transcriptionId, cancelPendingRequest]);

  // Clear translations cleanly if a job transitions away from 'completed' (e.g., retry)
  useEffect(() => {
    if (!status || status === 'completed') return;
    cancelPendingRequest();
    selectedTargetLanguageRef.current = '';
    prevSegmentTextsRef.current = new Map();

    setSelectedTargetLanguage('');
    setCacheState(EMPTY_CACHE_STATE);
    setErrorByLang({});
    setIsLoadingCached(false);
    setIsTranslating(false);
  }, [status, cancelPendingRequest]);

  // Keep cached segments synced when transcript segments change (e.g. via edit or refresh)
  useEffect(() => {
    const currentMap = new Map();
    if (Array.isArray(segments)) {
      for (const seg of segments) {
        if (seg?.id != null) {
          currentMap.set(seg.id, seg.text);
        }
      }
    }

    const prevMap = prevSegmentTextsRef.current;
    if (prevMap.size > 0) {
      const editedTextById = new Map();
      for (const [id, text] of currentMap.entries()) {
        if (prevMap.has(id) && prevMap.get(id) !== text) {
          editedTextById.set(id, text);
        }
      }

      if (editedTextById.size > 0) {
        setCacheState((prevState) =>
          pruneSegmentsFromCacheState(prevState, editedTextById)
        );
      }
    }

    prevSegmentTextsRef.current = currentMap;
  }, [segments]);

  const invalidateSegment = useCallback((segmentId, nextText) => {
    if (segmentId == null) return;

    const editedTextById = new Map([[segmentId, nextText]]);
    prevSegmentTextsRef.current.set(segmentId, nextText);

    setCacheState((prevState) =>
      pruneSegmentsFromCacheState(prevState, editedTextById)
    );
    setErrorByLang({});
  }, []);

  const loadCachedTranslation = useCallback(
    async (targetLanguage) => {
      if (!recordingId || status !== 'completed' || !targetLanguage) return null;

      cancelPendingRequest();
      const controller = new AbortController();
      abortRef.current = controller;
      const lifecycle = lifecycleRef.current;
      const requestId = requestSeqRef.current;

      setIsTranslating(false);
      setIsLoadingCached(true);
      setErrorByLang((prev) => {
        if (!prev[targetLanguage]) return prev;
        const next = { ...prev };
        delete next[targetLanguage];
        return next;
      });

      try {
        const data = await fetchTranscriptionTranslations(
          recordingId,
          targetLanguage,
          { signal: controller.signal }
        );
        if (
          lifecycle !== lifecycleRef.current ||
          requestId !== requestSeqRef.current ||
          selectedTargetLanguageRef.current !== targetLanguage
        ) {
          return null;
        }

        setCacheState((prevState) => {
          const nextNotTranslated = { ...prevState.notTranslatedByLang };
          delete nextNotTranslated[targetLanguage];
          return {
            byLang: { ...prevState.byLang, [targetLanguage]: data },
            notTranslatedByLang: nextNotTranslated,
          };
        });
        return data;
      } catch (err) {
        if (
          isCanceledError(err) ||
          lifecycle !== lifecycleRef.current ||
          requestId !== requestSeqRef.current ||
          selectedTargetLanguageRef.current !== targetLanguage
        ) {
          return null;
        }
        if (err?.response?.status === 401) return null;

        if (err?.response?.status === 404) {
          setCacheState((prevState) => ({
            ...prevState,
            notTranslatedByLang: {
              ...prevState.notTranslatedByLang,
              [targetLanguage]: true,
            },
          }));
          return null;
        }

        const msg = extractTranslationErrorMessage(
          err,
          'Unable to load existing translations.'
        );
        setErrorByLang((prev) => ({ ...prev, [targetLanguage]: msg }));
        return null;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (
          lifecycle === lifecycleRef.current &&
          requestId === requestSeqRef.current
        ) {
          setIsLoadingCached(false);
        }
      }
    },
    [recordingId, status, cancelPendingRequest]
  );

  const selectTargetLanguage = useCallback(
    async (nextLang) => {
      selectedTargetLanguageRef.current = nextLang;
      setSelectedTargetLanguage(nextLang);

      if (!nextLang) {
        cancelPendingRequest();
        setIsLoadingCached(false);
        setIsTranslating(false);
        return null;
      }

      setErrorByLang((prev) => {
        if (!prev[nextLang]) return prev;
        const next = { ...prev };
        delete next[nextLang];
        return next;
      });

      if (byLangRef.current[nextLang]) {
        cancelPendingRequest();
        setIsLoadingCached(false);
        setIsTranslating(false);
        return byLangRef.current[nextLang];
      }

      return loadCachedTranslation(nextLang);
    },
    [loadCachedTranslation, cancelPendingRequest]
  );

  const translateNow = useCallback(
    async ({
      targetLanguage = selectedTargetLanguageRef.current,
      forceRefresh = false,
    } = {}) => {
      if (!recordingId || status !== 'completed' || !targetLanguage) return null;

      cancelPendingRequest();
      const controller = new AbortController();
      abortRef.current = controller;
      const lifecycle = lifecycleRef.current;
      const requestId = requestSeqRef.current;

      setIsLoadingCached(false);
      setIsTranslating(true);
      setErrorByLang((prev) => {
        if (!prev[targetLanguage]) return prev;
        const next = { ...prev };
        delete next[targetLanguage];
        return next;
      });

      try {
        const data = await translateTranscriptionSegments(recordingId, {
          targetLanguage,
          forceRefresh,
          signal: controller.signal,
        });
        if (
          lifecycle !== lifecycleRef.current ||
          requestId !== requestSeqRef.current ||
          selectedTargetLanguageRef.current !== targetLanguage
        ) {
          return null;
        }

        setCacheState((prevState) => {
          const nextNotTranslated = { ...prevState.notTranslatedByLang };
          delete nextNotTranslated[targetLanguage];
          return {
            byLang: { ...prevState.byLang, [targetLanguage]: data },
            notTranslatedByLang: nextNotTranslated,
          };
        });
        return data;
      } catch (err) {
        if (
          isCanceledError(err) ||
          lifecycle !== lifecycleRef.current ||
          requestId !== requestSeqRef.current ||
          selectedTargetLanguageRef.current !== targetLanguage
        ) {
          return null;
        }
        if (err?.response?.status === 401) return null;

        const msg = extractTranslationErrorMessage(
          err,
          'Unable to translate transcript segments right now.'
        );
        setErrorByLang((prev) => ({ ...prev, [targetLanguage]: msg }));
        throw err;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (
          lifecycle === lifecycleRef.current &&
          requestId === requestSeqRef.current
        ) {
          setIsTranslating(false);
        }
      }
    },
    [recordingId, status, cancelPendingRequest]
  );

  const invalidate = useCallback(() => {
    cancelPendingRequest();
    setCacheState(EMPTY_CACHE_STATE);
    setErrorByLang({});
    setIsLoadingCached(false);
    setIsTranslating(false);
  }, [cancelPendingRequest]);

  const activeTranslation = selectedTargetLanguage
    ? cacheState.byLang[selectedTargetLanguage] || null
    : null;

  const isNotYetTranslated = Boolean(
    selectedTargetLanguage &&
      !activeTranslation &&
      cacheState.notTranslatedByLang[selectedTargetLanguage]
  );

  const translationError = selectedTargetLanguage
    ? errorByLang[selectedTargetLanguage] || ''
    : '';

  return {
    selectedTargetLanguage,
    activeTranslation,
    translationsByLang: cacheState.byLang,
    isNotYetTranslated,
    isLoadingCached,
    isTranslating,
    translationError,
    selectTargetLanguage,
    translateNow,
    loadCachedTranslation,
    invalidateSegment,
    invalidate,
  };
}
