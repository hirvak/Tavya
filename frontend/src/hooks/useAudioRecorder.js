import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSupportedAudioMimeType,
  isAudioRecordingSupported,
  mapMicrophoneError,
  validateRecordingFormat,
} from '../lib/audio';

const BAR_COUNT = 28;
const IDLE_LEVELS = Array.from({ length: BAR_COUNT }, () => 0.12);

function getMonotonicMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function useAudioRecorder() {
  const isSupported = isAudioRecordingSupported();

  const [status, setStatus] = useState('idle'); // 'idle' | 'requesting' | 'recording' | 'paused' | 'stopping' | 'stopped'
  const [permissionState, setPermissionState] = useState(
    isSupported ? 'prompt' : 'unsupported'
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [durationMs, setDurationMs] = useState(0);
  const [estimatedSizeBytes, setEstimatedSizeBytes] = useState(0);
  const [levels, setLevels] = useState(IDLE_LEVELS);
  const [hasAudioSignal, setHasAudioSignal] = useState(false);
  const [supportsPause, setSupportsPause] = useState(true);
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [recording, setRecording] = useState(null);

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const trackCleanupRef = useRef([]);
  const chunksRef = useRef([]);
  const estimatedSizeRef = useRef(0);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(null);
  const timerRef = useRef(null);
  const activeStartRef = useRef(0);
  const accumulatedMsRef = useRef(0);
  const objectUrlRef = useRef(null);
  const isStartingRef = useRef(false);
  const isStoppingRef = useRef(false);
  const disconnectNoticeRef = useRef('');
  const isUnmountedRef = useRef(false);
  const selectedDeviceIdRef = useRef(selectedDeviceId);

  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
  }, [selectedDeviceId]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopVisualizerAnimation = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopVisualizer = useCallback(() => {
    stopVisualizerAnimation();
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setHasAudioSignal(false);
  }, [stopVisualizerAnimation]);

  const detachTrackListeners = useCallback(() => {
    if (trackCleanupRef.current.length > 0) {
      trackCleanupRef.current.forEach((cleanup) => cleanup());
      trackCleanupRef.current = [];
    }
  }, []);

  const stopMediaTracks = useCallback(() => {
    detachTrackListeners();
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
  }, [detachTrackListeners]);

  const revokeCurrentUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.enumerateDevices
    ) {
      return [];
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (isUnmountedRef.current) return [];

      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, index) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${index + 1}`,
        }));
      setAudioDevices(inputs);

      if (
        selectedDeviceIdRef.current &&
        inputs.length > 0 &&
        !inputs.some((d) => d.deviceId === selectedDeviceIdRef.current)
      ) {
        setSelectedDeviceId('');
      }
      return inputs;
    } catch {
      return [];
    }
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    activeStartRef.current = getMonotonicMs();
    timerRef.current = window.setInterval(() => {
      const elapsed =
        accumulatedMsRef.current + (getMonotonicMs() - activeStartRef.current);
      setDurationMs(elapsed);
    }, 100);
  }, [stopTimer]);

  const runVisualizerLoop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser || isUnmountedRef.current) return;

    stopVisualizerAnimation();
    if (audioContextRef.current?.state === 'suspended') {
      audioContextRef.current.resume().catch(() => {});
    }

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const activeBins = Math.max(1, Math.min(dataArray.length, 20));
    let signalTicks = 0;

    const tick = () => {
      if (!analyserRef.current || isUnmountedRef.current) return;
      analyserRef.current.getByteFrequencyData(dataArray);

      let peak = 0;
      const nextLevels = Array.from({ length: BAR_COUNT }, (_, idx) => {
        // Mirror speech-relevant bins from center outward for balanced visual symmetry
        const centerOffset = Math.abs(idx - (BAR_COUNT - 1) / 2);
        const normalizedPos = centerOffset / ((BAR_COUNT - 1) / 2);
        const binIndex = Math.min(
          activeBins - 1,
          Math.floor(normalizedPos * activeBins)
        );
        const raw = dataArray[binIndex] / 255;
        if (raw > peak) peak = raw;
        return Math.max(0.12, Math.min(1, raw * 1.15 + 0.12));
      });

      if (peak > 0.04) {
        signalTicks = 12;
        setHasAudioSignal(true);
      } else if (signalTicks > 0) {
        signalTicks -= 1;
        if (signalTicks === 0) {
          setHasAudioSignal(false);
        }
      }

      setLevels(nextLevels);
      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopVisualizerAnimation]);

  const startVisualizer = useCallback(
    (stream) => {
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
        runVisualizerLoop();
      } catch {
        // Visualizer is progressive enhancement; recording continues if AudioContext fails
      }
    },
    [runVisualizerLoop]
  );

  // Passively monitor microphone permission & connected devices
  useEffect(() => {
    if (!isSupported) return undefined;

    let permStatus = null;
    let cancelled = false;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' })
        .then((result) => {
          if (cancelled) return;
          permStatus = result;
          setPermissionState(result.state);
          if (result.state === 'granted') {
            refreshDevices();
          }
          result.onchange = () => {
            if (!isUnmountedRef.current) {
              setPermissionState(result.state);
              if (result.state === 'granted') {
                refreshDevices();
              } else {
                setAudioDevices([]);
              }
            }
          };
        })
        .catch(() => {
          // Browsers like Firefox/Safari may not support querying 'microphone'
        });
    }

    const handleDeviceChange = () => {
      if (!isUnmountedRef.current) {
        refreshDevices();
      }
    };

    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    }

    return () => {
      cancelled = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
      if (navigator.mediaDevices?.removeEventListener) {
        navigator.mediaDevices.removeEventListener(
          'devicechange',
          handleDeviceChange
        );
      }
    };
  }, [isSupported, refreshDevices]);

  // Cleanup everything on unmount
  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      stopTimer();
      stopVisualizer();
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.ondataavailable = null;
        recorder.onerror = null;
        recorder.onstop = null;
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors during unmount
        }
      }
      mediaRecorderRef.current = null;
      stopMediaTracks();
      revokeCurrentUrl();
    };
  }, [stopTimer, stopVisualizer, stopMediaTracks, revokeCurrentUrl]);

  const attachTrackDisconnectGuard = useCallback(
    (stream, recorder) => {
      detachTrackListeners();
      const cleanups = [];

      for (const track of stream.getAudioTracks()) {
        const handleTrackEnded = () => {
          detachTrackListeners();
          refreshDevices();

          if (isUnmountedRef.current) return;
          if (mediaRecorderRef.current !== recorder) return;

          if (recorder.state !== 'inactive' && !isStoppingRef.current) {
            disconnectNoticeRef.current =
              'Your microphone disconnected unexpectedly. Audio captured before the disconnect has been preserved below.';
            isStoppingRef.current = true;
            if (recorder.state === 'paused') {
              activeStartRef.current = 0;
            } else if (activeStartRef.current) {
              accumulatedMsRef.current +=
                getMonotonicMs() - activeStartRef.current;
              activeStartRef.current = 0;
            }
            stopTimer();
            setDurationMs(accumulatedMsRef.current);
            setStatus('stopping');
            try {
              recorder.stop();
            } catch {
              isStoppingRef.current = false;
              stopVisualizer();
              stopMediaTracks();
              mediaRecorderRef.current = null;
              setStatus('idle');
              setError(
                'Your microphone disconnected and the active recording stopped.'
              );
            }
          }
        };

        track.addEventListener('ended', handleTrackEnded);
        cleanups.push(() => track.removeEventListener('ended', handleTrackEnded));
      }

      trackCleanupRef.current = cleanups;
    },
    [
      detachTrackListeners,
      refreshDevices,
      stopMediaTracks,
      stopTimer,
      stopVisualizer,
    ]
  );

  const requestAudioStream = useCallback(async () => {
    const chosenId = selectedDeviceIdRef.current;
    if (!chosenId) {
      return navigator.mediaDevices.getUserMedia({ audio: true });
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: chosenId } },
      });
    } catch (err) {
      if (
        err?.name === 'OverconstrainedError' ||
        err?.name === 'NotFoundError' ||
        err?.name === 'ConstraintNotSatisfiedError'
      ) {
        setSelectedDeviceId('');
        setNotice(
          'Previously selected microphone was unavailable, so the default microphone was used.'
        );
        return navigator.mediaDevices.getUserMedia({ audio: true });
      }
      throw err;
    }
  }, []);

  const recheckMicrophone = useCallback(async () => {
    if (!isSupported || isStartingRef.current) return;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      return;
    }

    setError('');
    setNotice('');
    try {
      const probeStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      probeStream.getTracks().forEach((t) => t.stop());
      if (isUnmountedRef.current) return;
      setPermissionState('granted');
      await refreshDevices();
      setNotice('Microphone is ready.');
    } catch (err) {
      if (isUnmountedRef.current) return;
      const mapped = mapMicrophoneError(err);
      setPermissionState(mapped.permission);
      setError(mapped.message);
    }
  }, [isSupported, refreshDevices]);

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
    disconnectNoticeRef.current = '';
    setError('');
    setNotice('');
    setStatus('requesting');
    revokeCurrentUrl();
    setRecording(null);
    chunksRef.current = [];
    estimatedSizeRef.current = 0;
    accumulatedMsRef.current = 0;
    activeStartRef.current = 0;
    setDurationMs(0);
    setEstimatedSizeBytes(0);
    setHasAudioSignal(false);

    let stream = null;
    try {
      stream = await requestAudioStream();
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
    refreshDevices();

    const preferredMime = getSupportedAudioMimeType();
    let recorder = null;
    try {
      recorder = preferredMime
        ? new window.MediaRecorder(stream, { mimeType: preferredMime })
        : new window.MediaRecorder(stream);
    } catch {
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
    setSupportsPause(typeof recorder.pause === 'function');

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
        estimatedSizeRef.current += event.data.size;
        setEstimatedSizeBytes(estimatedSizeRef.current);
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
      estimatedSizeRef.current = 0;
      setEstimatedSizeBytes(0);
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
      const detectedMime =
        recorder.mimeType || firstChunkType || preferredMime || '';
      const rawBlob = detectedMime
        ? new Blob(chunks, { type: detectedMime })
        : new Blob(chunks);

      const finalDuration =
        accumulatedMsRef.current +
        (activeStartRef.current ? getMonotonicMs() - activeStartRef.current : 0);
      activeStartRef.current = 0;

      const pendingDisconnectNotice = disconnectNoticeRef.current;
      disconnectNoticeRef.current = '';

      if (rawBlob.size === 0) {
        estimatedSizeRef.current = 0;
        setEstimatedSizeBytes(0);
        setStatus('idle');
        setLevels(IDLE_LEVELS);
        setError(
          pendingDisconnectNotice
            ? 'Microphone disconnected before any audio could be captured. Reconnect a microphone and try again.'
            : 'No audio data was captured. Please try recording again.'
        );
        return;
      }

      const actualMime = rawBlob.type || detectedMime || '';
      const formatCheck = validateRecordingFormat(actualMime);

      revokeCurrentUrl();
      const url = URL.createObjectURL(rawBlob);
      objectUrlRef.current = url;

      estimatedSizeRef.current = rawBlob.size;
      setEstimatedSizeBytes(rawBlob.size);
      setDurationMs(finalDuration);
      setLevels(IDLE_LEVELS);
      if (pendingDisconnectNotice) {
        setNotice(pendingDisconnectNotice);
      }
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

    attachTrackDisconnectGuard(stream, recorder);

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
    attachTrackDisconnectGuard,
    isSupported,
    refreshDevices,
    requestAudioStream,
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
    if (typeof recorder.pause !== 'function') {
      setNotice('Pause is not supported in this browser.');
      return;
    }

    try {
      recorder.pause();
      accumulatedMsRef.current += getMonotonicMs() - activeStartRef.current;
      activeStartRef.current = 0;
      stopTimer();
      stopVisualizerAnimation();
      setHasAudioSignal(false);
      setDurationMs(accumulatedMsRef.current);
      setStatus('paused');
    } catch (err) {
      setError(err?.message || 'Could not pause recording.');
    }
  }, [stopTimer, stopVisualizerAnimation]);

  const resumeRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'paused') return;
    if (typeof recorder.resume !== 'function') {
      setNotice('Resume is not supported in this browser.');
      return;
    }

    try {
      recorder.resume();
      setStatus('recording');
      startTimer();
      runVisualizerLoop();
    } catch (err) {
      setError(err?.message || 'Could not resume recording.');
    }
  }, [runVisualizerLoop, startTimer]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive' || isStoppingRef.current) {
      return;
    }

    isStoppingRef.current = true;
    if (recorder.state === 'paused') {
      activeStartRef.current = 0;
    } else if (activeStartRef.current) {
      accumulatedMsRef.current += getMonotonicMs() - activeStartRef.current;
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

  const cancelRecording = useCallback(() => {
    isStartingRef.current = false;
    isStoppingRef.current = false;
    disconnectNoticeRef.current = '';
    stopTimer();
    stopVisualizer();

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors while cancelling
      }
    }

    stopMediaTracks();
    chunksRef.current = [];
    estimatedSizeRef.current = 0;
    accumulatedMsRef.current = 0;
    activeStartRef.current = 0;
    setDurationMs(0);
    setEstimatedSizeBytes(0);
    setLevels(IDLE_LEVELS);
    setError('');
    setStatus('idle');
  }, [stopMediaTracks, stopTimer, stopVisualizer]);

  const deleteRecording = useCallback(() => {
    cancelRecording();
    revokeCurrentUrl();
    setRecording(null);
    setNotice('');
  }, [cancelRecording, revokeCurrentUrl]);

  return {
    isSupported,
    status,
    permissionState,
    error,
    notice,
    durationMs,
    estimatedSizeBytes,
    levels,
    hasAudioSignal,
    supportsPause,
    audioDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    recheckMicrophone,
    recording,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    deleteRecording,
  };
}
