import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSupportedAudioMimeType,
  isAudioRecordingSupported,
  mapMicrophoneError,
  validateRecordingFormat,
} from '../lib/audio';

const BAR_COUNT = 28;
const IDLE_LEVELS = Array.from({ length: BAR_COUNT }, () => 0.12);

export function useAudioRecorder() {
  const isSupported = isAudioRecordingSupported();

  const [status, setStatus] = useState('idle'); // 'idle' | 'recording' | 'paused' | 'stopping' | 'stopped'
  const [permissionState, setPermissionState] = useState(
    isSupported ? 'prompt' : 'unsupported'
  );
  const [error, setError] = useState('');
  const [durationMs, setDurationMs] = useState(0);
  const [levels, setLevels] = useState(IDLE_LEVELS);
  const [recording, setRecording] = useState(null);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const activeStartRef = useRef(0);
  const accumulatedMsRef = useRef(0);
  const objectUrlRef = useRef(null);
  const isStartingRef = useRef(false);
  const isStoppingRef = useRef(false);
  const isUnmountedRef = useRef(false);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopVisualizer = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  const stopMediaTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  const revokeCurrentUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    activeStartRef.current = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed =
        accumulatedMsRef.current + (Date.now() - activeStartRef.current);
      setDurationMs(elapsed);
    }, 100);
  }, [stopTimer]);

  const startVisualizer = useCallback((stream) => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current || isUnmountedRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const nextLevels = Array.from({ length: BAR_COUNT }, (_, idx) => {
          const binIndex = idx % dataArray.length;
          const normalized = dataArray[binIndex] / 255;
          return Math.max(0.12, Math.min(1, normalized * 1.15 + 0.12));
        });
        setLevels(nextLevels);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Visualizer is progressive enhancement; recording continues if AudioContext fails
    }
  }, []);

  // Inspect microphone permission status passively (never triggers a prompt)
  useEffect(() => {
    if (!isSupported || !navigator.permissions?.query) return;

    let permStatus = null;
    let cancelled = false;

    navigator.permissions
      .query({ name: 'microphone' })
      .then((result) => {
        if (cancelled) return;
        permStatus = result;
        setPermissionState(result.state);
        result.onchange = () => {
          if (!isUnmountedRef.current) {
            setPermissionState(result.state);
          }
        };
      })
      .catch(() => {
        // Browsers like Firefox/Safari may not support querying 'microphone'
      });

    return () => {
      cancelled = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, [isSupported]);

  // Cleanup everything on unmount
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      stopTimer();
      stopVisualizer();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors during unmount
        }
      }
      stopMediaTracks();
      revokeCurrentUrl();
    };
  }, [stopTimer, stopVisualizer, stopMediaTracks, revokeCurrentUrl]);

  const startRecording = useCallback(async () => {
    if (isStartingRef.current || isStoppingRef.current) return;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      return;
    }

    if (!isSupported) {
      setPermissionState('unsupported');
      setError('Audio recording is not supported in this browser.');
      return;
    }

    isStartingRef.current = true;
    setError('');
    revokeCurrentUrl();
    setRecording(null);
    chunksRef.current = [];
    accumulatedMsRef.current = 0;
    activeStartRef.current = 0;
    setDurationMs(0);

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      isStartingRef.current = false;
      const mapped = mapMicrophoneError(err);
      setPermissionState(mapped.permission);
      setError(mapped.message);
      setStatus('idle');
      return;
    }

    if (isUnmountedRef.current) {
      isStartingRef.current = false;
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    streamRef.current = stream;
    setPermissionState('granted');

    const preferredMime = getSupportedAudioMimeType();
    let recorder = null;
    try {
      recorder = preferredMime
        ? new window.MediaRecorder(stream, { mimeType: preferredMime })
        : new window.MediaRecorder(stream);
    } catch {
      // Fallback to browser default if MIME option is rejected
      try {
        recorder = new window.MediaRecorder(stream);
      } catch (fallbackErr) {
        isStartingRef.current = false;
        stopMediaTracks();
        setError(
          fallbackErr?.message ||
            'Could not initialize MediaRecorder with a supported audio format.'
        );
        setStatus('idle');
        return;
      }
    }

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      isStartingRef.current = false;
      isStoppingRef.current = false;
      if (isUnmountedRef.current) return;
      stopTimer();
      stopVisualizer();
      stopMediaTracks();
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      setStatus('idle');
      setLevels(IDLE_LEVELS);
      setError('An error occurred while recording audio. Please try again.');
    };

    recorder.onstop = () => {
      isStartingRef.current = false;
      isStoppingRef.current = false;
      stopTimer();
      stopVisualizer();
      stopMediaTracks();
      mediaRecorderRef.current = null;

      if (isUnmountedRef.current) {
        chunksRef.current = [];
        return;
      }

      const chunks = chunksRef.current;
      chunksRef.current = [];

      const firstChunkType = chunks.find((chunk) => chunk?.type)?.type || '';
      const detectedMime = recorder.mimeType || firstChunkType || preferredMime || '';
      const rawBlob = detectedMime
        ? new Blob(chunks, { type: detectedMime })
        : new Blob(chunks);

      const finalDuration =
        accumulatedMsRef.current +
        (activeStartRef.current ? Date.now() - activeStartRef.current : 0);
      activeStartRef.current = 0;

      if (rawBlob.size === 0) {
        setStatus('idle');
        setLevels(IDLE_LEVELS);
        setError('No audio data was captured. Please try recording again.');
        return;
      }

      const actualMime = rawBlob.type || detectedMime || '';
      const formatCheck = validateRecordingFormat(actualMime);

      revokeCurrentUrl();
      const url = URL.createObjectURL(rawBlob);
      objectUrlRef.current = url;

      setDurationMs(finalDuration);
      setLevels(IDLE_LEVELS);
      setRecording({
        blob: rawBlob,
        url,
        mimeType: actualMime,
        extension: formatCheck.extension,
        isUploadSupported: formatCheck.valid,
        formatError: formatCheck.error,
        sizeBytes: rawBlob.size,
        durationMs: finalDuration,
        createdAt: new Date().toISOString(),
      });
      setStatus('stopped');
    };

    try {
      recorder.start(250);
      isStartingRef.current = false;
      setStatus('recording');
      startTimer();
      startVisualizer(stream);
    } catch (startErr) {
      isStartingRef.current = false;
      stopMediaTracks();
      mediaRecorderRef.current = null;
      setError(startErr?.message || 'Could not start recording.');
      setStatus('idle');
    }
  }, [
    isSupported,
    revokeCurrentUrl,
    startTimer,
    startVisualizer,
    stopMediaTracks,
    stopTimer,
    stopVisualizer,
  ]);

  const pauseRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'recording') return;

    try {
      recorder.pause();
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = 0;
      stopTimer();
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setDurationMs(accumulatedMsRef.current);
      setStatus('paused');
    } catch (err) {
      setError(err?.message || 'Could not pause recording.');
    }
  }, [stopTimer]);

  const resumeRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'paused') return;

    try {
      recorder.resume();
      setStatus('recording');
      startTimer();
      if (analyserRef.current) {
        const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
        const tick = () => {
          if (!analyserRef.current || isUnmountedRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          const nextLevels = Array.from({ length: BAR_COUNT }, (_, idx) => {
            const normalized = dataArray[idx % dataArray.length] / 255;
            return Math.max(0.12, Math.min(1, normalized * 1.15 + 0.12));
          });
          setLevels(nextLevels);
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      }
    } catch (err) {
      setError(err?.message || 'Could not resume recording.');
    }
  }, [startTimer]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive' || isStoppingRef.current) {
      return;
    }

    isStoppingRef.current = true;
    if (recorder.state === 'paused') {
      activeStartRef.current = 0;
    } else if (activeStartRef.current) {
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = 0;
    }

    stopTimer();
    setDurationMs(accumulatedMsRef.current);
    setStatus('stopping');

    try {
      recorder.stop();
    } catch (err) {
      isStoppingRef.current = false;
      stopTimer();
      stopVisualizer();
      stopMediaTracks();
      mediaRecorderRef.current = null;
      setError(err?.message || 'Could not stop recording.');
      setStatus('idle');
    }
  }, [stopMediaTracks, stopTimer, stopVisualizer]);

  const deleteRecording = useCallback(() => {
    isStartingRef.current = false;
    isStoppingRef.current = false;
    stopTimer();
    stopVisualizer();
    stopMediaTracks();
    revokeCurrentUrl();
    chunksRef.current = [];
    setRecording(null);
    accumulatedMsRef.current = 0;
    activeStartRef.current = 0;
    setDurationMs(0);
    setLevels(IDLE_LEVELS);
    setError('');
    setStatus('idle');
  }, [revokeCurrentUrl, stopMediaTracks, stopTimer, stopVisualizer]);

  return {
    isSupported,
    status,
    permissionState,
    error,
    durationMs,
    levels,
    recording,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    deleteRecording,
  };
}
