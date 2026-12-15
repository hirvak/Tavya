import {
  Download,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import Button from '../ui/Button';

export default function RecorderControls({
  status,
  isSupported,
  hasRecording,
  isBusy = false,
  onStart,
  onPause,
  onResume,
  onStop,
  onDownload,
  onDelete,
}) {
  if (status === 'idle') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="primary"
          size="lg"
          leftIcon={Mic}
          onClick={onStart}
          disabled={!isSupported || isBusy}
          className="rounded-full px-6"
        >
          Start Recording
        </Button>
      </div>
    );
  }

  if (status === 'recording') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="secondary"
          size="lg"
          leftIcon={Pause}
          onClick={onPause}
          className="rounded-full px-5"
        >
          Pause
        </Button>
        <Button
          variant="danger"
          size="lg"
          leftIcon={Square}
          onClick={onStop}
          className="rounded-full px-6"
        >
          Stop Recording
        </Button>
      </div>
    );
  }

  if (status === 'paused') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="primary"
          size="lg"
          leftIcon={Play}
          onClick={onResume}
          className="rounded-full px-6"
        >
          Resume
        </Button>
        <Button
          variant="danger"
          size="lg"
          leftIcon={Square}
          onClick={onStop}
          className="rounded-full px-6"
        >
          Stop Recording
        </Button>
      </div>
    );
  }

  if (status === 'stopping') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button
          variant="secondary"
          size="lg"
          loading
          disabled
          className="rounded-full px-6"
        >
          Finalizing recording...
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
      <Button
        variant="secondary"
        size="md"
        leftIcon={RotateCcw}
        onClick={onStart}
        disabled={!isSupported || isBusy}
      >
        Re-record
      </Button>
      <Button
        variant="primary"
        size="md"
        leftIcon={Download}
        onClick={onDownload}
        disabled={!hasRecording || isBusy}
      >
        Download Recording
      </Button>
      <Button
        variant="danger"
        size="md"
        leftIcon={Trash2}
        onClick={onDelete}
        disabled={!hasRecording || isBusy}
      >
        Delete
      </Button>
    </div>
  );
}
