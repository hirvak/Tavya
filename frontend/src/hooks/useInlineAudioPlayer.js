import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRecordingAudioBlob } from '../api/recordings';

/**
 * Single-active authenticated blob audio player for Audio Library cards.
 * Ensures only one recording loads or plays at a time and revokes ObjectURLs safely.
 */
export function useInlineAudioPlayer() {
  const audioRef = useRef(null);
  const objectUrlRef = useRef(null);
  const loadedIdRef = useRef(null);
  const abortControllerRef = useRef(null);
  const lifecycleRef = useRef(0);

  const [activeRecordingId, setActiveRecordingId] = useState(null);
  const [loadingId, setLoadingId] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [audioErrorId, setAudioErrorId] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const abortPendingFetch = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const revokeLoadedUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    loadedIdRef.current = null;
  }, []);

  const resetAudioElement = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const handleLoadedMetadata = () => {
      const d = audio.duration;
      if (Number.isFinite(d) && d > 0) {
        setDurationMs(Math.round(d * 1000));
      }
    };

    const handleTimeUpdate = () => {
      setCurrentTimeMs(Math.round(audio.currentTime * 1000));
    };

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTimeMs(0);
    };
    const handleError = () => {
      setIsPlaying(false);
      if (loadedIdRef.current !== null) {
        setAudioErrorId(loadedIdRef.current);
        setErrorMessage('Unable to play this audio file in the browser.');
      }
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      lifecycleRef.current += 1;
      abortPendingFetch();
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
      revokeLoadedUrl();
    };
  }, [abortPendingFetch, revokeLoadedUrl]);

  const stopRecording = useCallback(
    (targetId = null) => {
      if (
        targetId !== null &&
        targetId !== activeRecordingId &&
        targetId !== loadingId &&
        targetId !== loadedIdRef.current
      ) {
        return;
      }

      lifecycleRef.current += 1;
      abortPendingFetch();
      resetAudioElement();
      revokeLoadedUrl();

      setActiveRecordingId(null);
      setLoadingId(null);
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setDurationMs(0);
      setAudioErrorId(null);
      setErrorMessage('');
    },
    [
      abortPendingFetch,
      activeRecordingId,
      loadingId,
      resetAudioElement,
      revokeLoadedUrl,
    ]
  );

  const togglePlay = useCallback(
    async (recording) => {
      if (!recording?.id || !audioRef.current) return;
      const audio = audioRef.current;

      // Toggle existing loaded recording without re-fetching blob
      if (loadedIdRef.current === recording.id && objectUrlRef.current) {
        setAudioErrorId(null);
        setErrorMessage('');
        if (!audio.paused) {
          audio.pause();
        } else {
          try {
            await audio.play();
          } catch {
            setIsPlaying(false);
            setAudioErrorId(recording.id);
            setErrorMessage('Playback was blocked or failed in this browser.');
          }
        }
        return;
      }

      // Switch to a new recording cleanly
      const requestLifecycle = ++lifecycleRef.current;
      abortPendingFetch();
      resetAudioElement();
      revokeLoadedUrl();

      const fallbackDurationMs = Math.max(
        0,
        Math.round((recording.duration || 0) * 1000)
      );

      setActiveRecordingId(recording.id);
      setLoadingId(recording.id);
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setDurationMs(fallbackDurationMs);
      setAudioErrorId(null);
      setErrorMessage('');

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const blob = await fetchRecordingAudioBlob(recording.id, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || requestLifecycle !== lifecycleRef.current) {
          return;
        }

        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        loadedIdRef.current = recording.id;
        setLoadingId(null);

        audio.src = url;
        audio.currentTime = 0;

        try {
          await audio.play();
        } catch {
          if (requestLifecycle === lifecycleRef.current) {
            setIsPlaying(false);
            setAudioErrorId(recording.id);
            setErrorMessage('Playback was blocked or failed in this browser.');
          }
        }
      } catch (err) {
        if (controller.signal.aborted || requestLifecycle !== lifecycleRef.current) {
          return;
        }
        if (err?.response?.status === 401) return;

        setLoadingId(null);
        setIsPlaying(false);
        setAudioErrorId(recording.id);
        setErrorMessage(
          !err?.response
            ? "Can't reach the server to load audio."
            : 'Unable to load audio stream.'
        );
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [abortPendingFetch, resetAudioElement, revokeLoadedUrl]
  );

  const seekTo = useCallback((recordingId, nextMs) => {
    const audio = audioRef.current;
    if (!audio || loadedIdRef.current !== recordingId) return;
    if (!Number.isFinite(nextMs) || nextMs < 0) return;

    const clampedSec = nextMs / 1000;
    audio.currentTime = clampedSec;
    setCurrentTimeMs(Math.round(clampedSec * 1000));
  }, []);

  return {
    activeRecordingId,
    loadingId,
    isPlaying,
    currentTimeMs,
    durationMs,
    audioErrorId,
    errorMessage,
    togglePlay,
    seekTo,
    stopRecording,
  };
}
