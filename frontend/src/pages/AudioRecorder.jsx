import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { uploadRecording } from '../api/recordings';
import { startTranscription } from '../api/transcriptions';
import AudioPreviewCard from '../components/recorder/AudioPreviewCard';
import RecorderControls from '../components/recorder/RecorderControls';
import SaveRecordingCard from '../components/recorder/SaveRecordingCard';
import WaveformVisualizer from '../components/recorder/WaveformVisualizer';
import { Pill } from '../components/ui/Badge';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { useSoundFeedback } from '../hooks/useSoundFeedback';
import {
  MAX_RECORDING_SIZE_BYTES,
  MAX_RECORDING_SIZE_MB,
  formatFileSize,
  validateRecordingFormat,
} from '../lib/audio';
import { formatDetailedDate } from '../lib/formatDate';

const PERMISSION_DISPLAY = {
  prompt: {
    label: 'Microphone: Ask on start',
    variant: 'neutral',
    icon: Info,
  },
  granted: {
    label: 'Microphone: Granted',
    variant: 'success',
    icon: CheckCircle2,
  },
  denied: {
    label: 'Microphone: Denied',
    variant: 'danger',
    icon: ShieldAlert,
  },
  unavailable: {
    label: 'Microphone: Unavailable',
    variant: 'danger',
    icon: MicOff,
  },
  unsupported: {
    label: 'Browser unsupported',
    variant: 'danger',
    icon: MicOff,
  },
  error: {
    label: 'Microphone error',
    variant: 'danger',
    icon: AlertCircle,
  },
};

function extractApiError(err, fallbackMessage) {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  return fallbackMessage;
}

export default function AudioRecorder() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { playSound } = useSoundFeedback();
  const {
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
  } = useAudioRecorder();

  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [transcriptionLanguage, setTranscriptionLanguage] = useState('');
  const [enableDiarization, setEnableDiarization] = useState(false);
  const [saveAction, setSaveAction] = useState(null); // null | 'save' | 'transcribe' | 'retry-transcription'
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saveError, setSaveError] = useState('');
  const [savedRecording, setSavedRecording] = useState(null);
  const [transcriptionError, setTranscriptionError] = useState('');
  const [discardAction, setDiscardAction] = useState(null); // null | 'delete' | 'rerecord' | 'cancel-active'
  const [statusAnnouncement, setStatusAnnouncement] = useState('');

  const isSubmittingRef = useRef(false);
  const savedRecordingRef = useRef(null);
  const uploadAbortRef = useRef(null);
  const previewRef = useRef(null);
  const prevStatusRef = useRef(status);

  useEffect(() => {
    isSubmittingRef.current = false;
    savedRecordingRef.current = null;
    setSaveAction(null);
    setUploadProgress(0);
    setSaveError('');
    setSavedRecording(null);
    setTranscriptionError('');
    setTitleError('');
    setTranscriptionLanguage('');
    setEnableDiarization(false);
    setDiscardAction(null);

    if (recording) {
      setTitle(`Voice recording - ${formatDetailedDate(recording.createdAt)}`);
    } else {
      setTitle('');
    }
  }, [recording]);

  const isBusy = saveAction !== null;
  const hasActiveRecording =
    status === 'requesting' ||
    status === 'recording' ||
    status === 'paused' ||
    status === 'stopping';
  const hasUnsavedRecording =
    status === 'stopped' && Boolean(recording) && !savedRecording;
  const shouldWarnBeforeUnload = hasActiveRecording || hasUnsavedRecording;

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev === status) return;

    if (status === 'requesting') {
      setStatusAnnouncement('Requesting microphone access.');
    } else if (status === 'recording') {
      if (prev === 'requesting') {
        playSound('start');
      }
      setStatusAnnouncement(
        prev === 'paused' ? 'Recording resumed.' : 'Recording started.'
      );
    } else if (status === 'paused') {
      setStatusAnnouncement('Recording paused.');
    } else if (status === 'stopping') {
      setStatusAnnouncement('Finalizing recording.');
    } else if (status === 'stopped') {
      playSound('stop');
      setStatusAnnouncement('Recording finished and ready for preview.');
    } else if (status === 'idle' && (prev === 'recording' || prev === 'paused')) {
      setStatusAnnouncement('Recording cancelled.');
    }
  }, [playSound, status]);

  useEffect(() => {
    return () => {
      if (uploadAbortRef.current) {
        uploadAbortRef.current.abort();
        uploadAbortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!shouldWarnBeforeUnload) return undefined;

    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [shouldWarnBeforeUnload]);

  const permInfo = PERMISSION_DISPLAY[permissionState] || PERMISSION_DISPLAY.prompt;
  const PermIcon = permInfo.icon;

  const handleDownload = () => {
    if (!recording?.url || isBusy) return;

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    const filename = recording.extension
      ? `voicenote-${timestamp}.${recording.extension}`
      : `voicenote-${timestamp}`;

    const anchor = document.createElement('a');
    anchor.href = recording.url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    showToast({
      title: 'Download started',
      message: `Saved as ${filename}`,
      variant: 'success',
    });
  };

  const handleRequestRerecord = () => {
    if (isBusy) return;
    if (hasUnsavedRecording) {
      setDiscardAction('rerecord');
      return;
    }
    startRecording();
  };

  const handleRequestDelete = () => {
    if (isBusy) return;
    if (hasUnsavedRecording) {
      setDiscardAction('delete');
      return;
    }
    deleteRecording();
    showToast({
      title: 'Recording cleared',
      message: 'You can start a new recording whenever you are ready.',
      variant: 'info',
    });
  };

  const handleRequestCancelActive = useCallback(() => {
    if (status !== 'recording' && status !== 'paused') return;
    if (durationMs < 1500 && estimatedSizeBytes === 0) {
      cancelRecording();
      showToast({
        title: 'Recording cancelled',
        message: 'Capture session stopped and cleared.',
        variant: 'info',
      });
      return;
    }
    setDiscardAction('cancel-active');
  }, [cancelRecording, durationMs, estimatedSizeBytes, showToast, status]);

  const handleConfirmDiscard = () => {
    const action = discardAction;
    setDiscardAction(null);

    if (action === 'cancel-active') {
      cancelRecording();
      showToast({
        title: 'Recording cancelled',
        message: 'The active session was discarded.',
        variant: 'info',
      });
      return;
    }

    if (action === 'rerecord') {
      startRecording();
      return;
    }

    if (action === 'delete') {
      deleteRecording();
      showToast({
        title: 'Recording discarded',
        message: 'The unsaved recording was removed from this session.',
        variant: 'info',
      });
    }
  };

  // Safe page-level keyboard shortcuts: Space, S (stop), Esc (cancel active capture)
  useEffect(() => {
    if (!isSupported) return undefined;

    const handleKeyDown = (event) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.repeat
      ) {
        return;
      }

      if (
        discardAction !== null ||
        document.querySelector('[role="dialog"][aria-modal="true"]')
      ) {
        return;
      }

      const target = event.target;
      if (
        target instanceof Element &&
        (target.isContentEditable ||
          target.closest(
            'button, a, input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="button"], [role="dialog"]'
          ))
      ) {
        return;
      }

      if (event.key === ' ' || event.code === 'Space') {
        if (status === 'idle' && !isBusy) {
          event.preventDefault();
          startRecording();
        } else if (status === 'recording' && supportsPause) {
          event.preventDefault();
          pauseRecording();
        } else if (status === 'paused' && supportsPause) {
          event.preventDefault();
          resumeRecording();
        } else if (status === 'stopped' && recording && !isBusy) {
          event.preventDefault();
          previewRef.current?.togglePlayback?.();
        }
      } else if (
        (event.key === 's' || event.key === 'S') &&
        (status === 'recording' || status === 'paused')
      ) {
        event.preventDefault();
        stopRecording();
      } else if (
        event.key === 'Escape' &&
        (status === 'recording' || status === 'paused')
      ) {
        event.preventDefault();
        handleRequestCancelActive();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    discardAction,
    handleRequestCancelActive,
    isBusy,
    isSupported,
    pauseRecording,
    recording,
    resumeRecording,
    startRecording,
    status,
    stopRecording,
    supportsPause,
  ]);

  const validateForUpload = () => {
    if (!recording?.blob || recording.sizeBytes <= 0) {
      setSaveError('This recording is empty and cannot be uploaded.');
      return null;
    }

    const formatCheck = validateRecordingFormat(recording.mimeType);
    if (!formatCheck.valid) {
      setSaveError(formatCheck.error);
      return null;
    }

    if (recording.sizeBytes > MAX_RECORDING_SIZE_BYTES) {
      setSaveError(
        `This recording (${formatFileSize(
          recording.sizeBytes
        )}) exceeds the ${MAX_RECORDING_SIZE_MB} MB upload limit.`
      );
      return null;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError('Recording title cannot be blank.');
      return null;
    }
    if (trimmedTitle.length > 255) {
      setTitleError('Title must be 255 characters or less.');
      return null;
    }

    return {
      trimmedTitle,
      extension: formatCheck.extension,
    };
  };

  const uploadCurrentRecording = async ({ trimmedTitle, extension }) => {
    const timestamp = new Date(recording.createdAt || Date.now())
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    const filename = `voicenote-${timestamp}.${extension}`;
    const audioFile = new File([recording.blob], filename, {
      type: recording.mimeType || recording.blob.type,
    });

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    try {
      const created = await uploadRecording(audioFile, {
        title: trimmedTitle,
        source: 'recorded',
        signal: controller.signal,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(
              Math.min(
                100,
                Math.round((progressEvent.loaded / progressEvent.total) * 100)
              )
            );
          }
        },
      });

      savedRecordingRef.current = created;
      setSavedRecording(created);
      playSound('success');
      return created;
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
      }
    }
  };

  const handleCancelUpload = () => {
    if (uploadAbortRef.current) {
      uploadAbortRef.current.abort();
      uploadAbortRef.current = null;
    }
  };

  const isUploadCancelledError = (err) =>
    err?.name === 'CanceledError' ||
    err?.name === 'AbortError' ||
    err?.code === 'ERR_CANCELED';

  const handleSaveToLibrary = async () => {
    if (isSubmittingRef.current || savedRecordingRef.current) return;

    setSaveError('');
    setTitleError('');
    setTranscriptionError('');

    const validated = validateForUpload();
    if (!validated) return;

    isSubmittingRef.current = true;
    setSaveAction('save');
    setUploadProgress(0);

    try {
      const created = await uploadCurrentRecording(validated);
      showToast({
        title: 'Recording saved',
        message: `'${created.title}' was added to your Audio Library.`,
        variant: 'success',
      });
    } catch (err) {
      if (isUploadCancelledError(err)) {
        showToast({
          title: 'Upload cancelled',
          message:
            'Your local recording is preserved — you can retry upload or download it.',
          variant: 'info',
        });
        return;
      }
      if (err?.response?.status === 401) return;
      const message = extractApiError(
        err,
        'Unable to save recording. Please try again.'
      );
      setSaveError(message);
      showToast({
        title: 'Save failed',
        message,
        variant: 'error',
      });
    } finally {
      isSubmittingRef.current = false;
      setSaveAction(null);
      setUploadProgress(0);
    }
  };

  const queueTranscriptionAndOpen = async (targetRecording) => {
    try {
      await startTranscription(targetRecording.id, {
        language: transcriptionLanguage || null,
        enableDiarization,
      });
      showToast({
        title: 'Recording saved & queued',
        message: 'Transcription has been queued.',
        variant: 'success',
      });
      navigate(`/recordings/${targetRecording.id}`);
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = extractApiError(
        err,
        'Could not start transcription automatically. Open the recording or retry below.'
      );
      setTranscriptionError(message);
      showToast({
        title: 'Recording saved, transcription failed to start',
        message,
        variant: 'error',
      });
    }
  };

  const handleSaveAndTranscribe = async () => {
    if (isSubmittingRef.current) return;

    setSaveError('');
    setTitleError('');
    setTranscriptionError('');

    let targetRecording = savedRecordingRef.current;

    if (!targetRecording) {
      const validated = validateForUpload();
      if (!validated) return;

      isSubmittingRef.current = true;
      setSaveAction('transcribe');
      setUploadProgress(0);

      try {
        targetRecording = await uploadCurrentRecording(validated);
      } catch (err) {
        if (isUploadCancelledError(err)) {
          showToast({
            title: 'Upload cancelled',
            message:
              'Your local recording is preserved — you can retry anytime.',
            variant: 'info',
          });
          return;
        }
        if (err?.response?.status === 401) return;
        const message = extractApiError(
          err,
          'Unable to upload recording. Please try again.'
        );
        setSaveError(message);
        showToast({
          title: 'Upload failed',
          message,
          variant: 'error',
        });
        return;
      } finally {
        if (!savedRecordingRef.current) {
          isSubmittingRef.current = false;
          setSaveAction(null);
          setUploadProgress(0);
        }
      }
    } else {
      isSubmittingRef.current = true;
      setSaveAction('retry-transcription');
    }

    try {
      await queueTranscriptionAndOpen(targetRecording);
    } finally {
      isSubmittingRef.current = false;
      setSaveAction(null);
      setUploadProgress(0);
    }
  };

  const handleRetryTranscription = async () => {
    if (isSubmittingRef.current || !savedRecordingRef.current) return;

    isSubmittingRef.current = true;
    setSaveAction('retry-transcription');
    setTranscriptionError('');

    try {
      await queueTranscriptionAndOpen(savedRecordingRef.current);
    } finally {
      isSubmittingRef.current = false;
      setSaveAction(null);
    }
  };

  return (
    <div className="max-w-[740px] mx-auto space-y-6">
      <header className="border-b border-border pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="type-eyebrow text-ink-muted">
            Audio Studio
          </p>
          <h1 className="type-page-title text-ink">
            Audio Recorder
          </h1>
          <p className="type-body-sm text-ink-secondary max-w-xl">
            Capture voice memos in your browser, review playback, and save them
            to your Audio Library to transcribe.
          </p>
        </div>

        <Pill
          variant={permInfo.variant}
          dot
          className="self-start sm:self-auto shrink-0"
        >
          <PermIcon size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{permInfo.label}</span>
        </Pill>
      </header>

      {!isSupported ? (
        <Card
          variant="standard"
          role="alert"
          className="border-danger/40 flex items-start gap-3"
        >
          <MicOff
            size={18}
            strokeWidth={1.75}
            className="text-danger-ink shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h2 className="type-card-title text-ink">
              Browser recording unavailable
            </h2>
            <p className="type-body-sm text-ink-secondary">
              This browser does not support{' '}
              <span className="type-label text-ink">MediaRecorder</span> or{' '}
              <span className="type-label text-ink">getUserMedia</span>. Try a
              recent Chromium, Firefox, or Safari browser.
            </p>
          </div>
        </Card>
      ) : null}

      {error ? (
        <Card
          variant="standard"
          role="alert"
          className="!p-4 border-danger/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger-ink shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="text-sm text-danger-ink">{error}</p>
              {permissionState === 'denied' ? (
                <p className="text-xs text-ink-secondary">
                  Allow microphone access in your browser&apos;s site settings
                  near the address bar, then click Re-check mic.
                </p>
              ) : null}
            </div>
          </div>

          {isSupported ? (
            <button
              type="button"
              onClick={recheckMicrophone}
              disabled={hasActiveRecording || isBusy}
              className="self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-sunken text-xs font-medium text-ink hover:border-accent/40 transition-[border-color,color] duration-150 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Re-check mic</span>
            </button>
          ) : null}
        </Card>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="bg-accent-soft border border-accent/25 rounded-[12px] p-3.5 flex items-start gap-2.5 text-sm text-ink"
        >
          <Info
            size={17}
            strokeWidth={1.75}
            className="text-accent-hover shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-xs sm:text-sm leading-relaxed">{notice}</p>
        </div>
      ) : null}

      <div className="sr-only" aria-live="polite">
        {statusAnnouncement}
      </div>

      {/* Calm studio recording stage */}
      <Card as="section" variant="feature" className="space-y-5">
        {isSupported &&
        audioDevices.length > 0 &&
        (status === 'idle' || status === 'stopped') ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-studio-border">
            <label
              htmlFor="recorder-mic-select"
              className="inline-flex items-center gap-1.5 type-label text-studio-muted"
            >
              <Mic size={14} strokeWidth={1.75} className="text-accent" aria-hidden="true" />
              <span>Microphone input</span>
            </label>
            <select
              id="recorder-mic-select"
              value={selectedDeviceId}
              disabled={isBusy}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="max-w-full sm:max-w-xs min-h-9 py-1.5 bg-surface type-input text-ink rounded-[10px] border border-studio-border focus:border-accent px-2.5 cursor-pointer disabled:opacity-50"
            >
              <option value="">System default microphone</option>
              {audioDevices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <WaveformVisualizer
          status={status}
          durationMs={durationMs}
          levels={levels}
          estimatedSizeBytes={estimatedSizeBytes}
          hasAudioSignal={hasAudioSignal}
        />

        <RecorderControls
          status={status}
          isSupported={isSupported}
          hasRecording={Boolean(recording)}
          isBusy={isBusy}
          supportsPause={supportsPause}
          onStart={handleRequestRerecord}
          onPause={pauseRecording}
          onResume={resumeRecording}
          onStop={stopRecording}
          onCancel={handleRequestCancelActive}
          onDownload={handleDownload}
          onDelete={handleRequestDelete}
        />

        {isSupported ? (
          <p className="hidden sm:block text-center type-mono text-studio-muted">
            {status === 'recording' || status === 'paused'
              ? 'Shortcuts: Space pause/resume · S stop · Esc cancel'
              : status === 'stopped'
              ? 'Shortcut: Space play/pause preview'
              : 'Shortcut: Space start recording'}
          </p>
        ) : null}
      </Card>

      {status === 'stopped' && recording ? (
        <>
          <AudioPreviewCard
            ref={previewRef}
            recording={recording}
            isSaved={Boolean(savedRecording)}
          />

          <SaveRecordingCard
            recording={recording}
            title={title}
            titleError={titleError}
            onTitleChange={(nextValue) => {
              setTitle(nextValue);
              if (titleError) setTitleError('');
              if (saveError) setSaveError('');
            }}
            transcriptionLanguage={transcriptionLanguage}
            onTranscriptionLanguageChange={setTranscriptionLanguage}
            enableDiarization={enableDiarization}
            onEnableDiarizationChange={setEnableDiarization}
            saveAction={saveAction}
            uploadProgress={uploadProgress}
            saveError={saveError}
            savedRecording={savedRecording}
            transcriptionError={transcriptionError}
            onSave={handleSaveToLibrary}
            onSaveAndTranscribe={handleSaveAndTranscribe}
            onCancelUpload={handleCancelUpload}
            onRetryTranscription={handleRetryTranscription}
            onOpenRecording={(recordingId) =>
              navigate(`/recordings/${recordingId}`)
            }
            onOpenLibrary={() => navigate('/library')}
          />
        </>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(discardAction)}
        onClose={() => setDiscardAction(null)}
        onConfirm={handleConfirmDiscard}
        title={
          discardAction === 'cancel-active'
            ? 'Cancel active recording?'
            : discardAction === 'rerecord'
            ? 'Replace unsaved recording?'
            : 'Discard unsaved recording?'
        }
        description={
          discardAction === 'cancel-active'
            ? 'Audio captured so far in this session will be discarded. Any recordings already saved in your library are untouched.'
            : 'This recording has not been saved to your Audio Library yet. Continuing will permanently discard it from this browser session.'
        }
        cancelLabel="Keep Recording"
        confirmLabel={
          discardAction === 'rerecord'
            ? 'Discard & Re-record'
            : 'Discard Recording'
        }
        confirmVariant="danger"
      />
    </div>
  );
}
