import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Info, MicOff, ShieldAlert } from 'lucide-react';
import { uploadRecording } from '../api/recordings';
import { startTranscription } from '../api/transcriptions';
import AudioPreviewCard from '../components/recorder/AudioPreviewCard';
import RecorderControls from '../components/recorder/RecorderControls';
import SaveRecordingCard from '../components/recorder/SaveRecordingCard';
import WaveformVisualizer from '../components/recorder/WaveformVisualizer';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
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
  const {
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
  const [discardAction, setDiscardAction] = useState(null); // null | 'delete' | 'rerecord'

  const isSubmittingRef = useRef(false);
  const savedRecordingRef = useRef(null);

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
    status === 'recording' || status === 'paused' || status === 'stopping';
  const hasUnsavedRecording =
    status === 'stopped' && Boolean(recording) && !savedRecording;
  const shouldWarnBeforeUnload = hasActiveRecording || hasUnsavedRecording;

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

  const handleConfirmDiscard = () => {
    const action = discardAction;
    setDiscardAction(null);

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

    const created = await uploadRecording(audioFile, {
      title: trimmedTitle,
      source: 'recorded',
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
    return created;
  };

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
    <div className="max-w-[780px] mx-auto space-y-6">
      <header className="rounded-2xl bg-surface border border-border px-5 py-5 sm:px-7 sm:py-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Audio Studio
          </p>
          <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink tracking-tight leading-tight">
            Audio Recorder
          </h1>
          <p className="text-sm text-ink-secondary max-w-xl">
            Capture voice memos in your browser, preview playback, and save them
            to your Audio Library to transcribe.
          </p>
        </div>

        <Badge variant={permInfo.variant} className="self-start sm:self-auto shrink-0">
          <PermIcon size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{permInfo.label}</span>
        </Badge>
      </header>

      {!isSupported ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-xl p-5 flex items-start gap-3"
        >
          <MicOff
            size={18}
            strokeWidth={1.75}
            className="text-danger shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-ink">
              Browser recording unavailable
            </h2>
            <p className="text-sm text-ink-secondary">
              This browser does not support{' '}
              <code className="font-mono text-xs">MediaRecorder</code> or{' '}
              <code className="font-mono text-xs">getUserMedia</code>. Try a
              recent Chromium, Firefox, or Safari browser.
            </p>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-xl p-4 flex items-start gap-3"
        >
          <AlertCircle
            size={18}
            strokeWidth={1.75}
            className="text-danger shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-sm text-danger">{error}</p>
        </div>
      ) : null}

      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-8 shadow-[var(--shadow-card)] space-y-6">
        <WaveformVisualizer
          status={status}
          durationMs={durationMs}
          levels={levels}
        />

        <RecorderControls
          status={status}
          isSupported={isSupported}
          hasRecording={Boolean(recording)}
          isBusy={isBusy}
          onStart={handleRequestRerecord}
          onPause={pauseRecording}
          onResume={resumeRecording}
          onStop={stopRecording}
          onDownload={handleDownload}
          onDelete={handleRequestDelete}
        />
      </section>

      {status === 'stopped' && recording ? (
        <>
          <AudioPreviewCard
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
            onRetryTranscription={handleRetryTranscription}
            onOpenRecording={(recordingId) =>
              navigate(`/recordings/${recordingId}`)
            }
            onOpenLibrary={() => navigate('/library')}
          />
        </>
      ) : null}

      <Modal
        isOpen={Boolean(discardAction)}
        onClose={() => setDiscardAction(null)}
        title={
          discardAction === 'rerecord'
            ? 'Replace unsaved recording?'
            : 'Discard unsaved recording?'
        }
        description="This recording has not been saved to your Audio Library yet. Continuing will permanently discard it from this browser session."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscardAction(null)}>
              Keep Recording
            </Button>
            <Button variant="danger" onClick={handleConfirmDiscard}>
              {discardAction === 'rerecord'
                ? 'Discard & Re-record'
                : 'Discard Recording'}
            </Button>
          </>
        }
      />
    </div>
  );
}
