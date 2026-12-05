import { AlertCircle, CheckCircle2, Info, MicOff, ShieldAlert } from 'lucide-react';
import AudioPreviewCard from '../components/recorder/AudioPreviewCard';
import RecorderControls from '../components/recorder/RecorderControls';
import WaveformVisualizer from '../components/recorder/WaveformVisualizer';
import Badge from '../components/ui/Badge';
import { useToast } from '../components/ui/Toast';
import { useAudioRecorder } from '../hooks/useAudioRecorder';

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

export default function AudioRecorder() {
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

  const permInfo = PERMISSION_DISPLAY[permissionState] || PERMISSION_DISPLAY.prompt;
  const PermIcon = permInfo.icon;

  const handleDownload = () => {
    if (!recording?.url) return;

    const timestamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    const filename = `voicenote-${timestamp}.${recording.extension}`;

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

  const handleDelete = () => {
    deleteRecording();
    showToast({
      title: 'Recording cleared',
      message: 'You can start a new recording whenever you are ready.',
      variant: 'info',
    });
  };

  return (
    <div className="max-w-[720px] mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-5">
        <div className="space-y-1.5">
          <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">
            Audio Recorder
          </h1>
          <p className="text-sm text-ink-secondary">
            Capture voice memos directly in your browser, preview playback, and
            download locally.
          </p>
        </div>

        <Badge variant={permInfo.variant} className="self-start sm:self-auto">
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

      <section className="bg-surface border border-border rounded-xl p-6 sm:p-8 space-y-6">
        <WaveformVisualizer
          status={status}
          durationMs={durationMs}
          levels={levels}
        />

        <RecorderControls
          status={status}
          isSupported={isSupported}
          hasRecording={Boolean(recording)}
          onStart={startRecording}
          onPause={pauseRecording}
          onResume={resumeRecording}
          onStop={stopRecording}
          onDownload={handleDownload}
          onDelete={handleDelete}
        />
      </section>

      {status === 'stopped' && recording ? (
        <AudioPreviewCard recording={recording} />
      ) : null}
    </div>
  );
}
