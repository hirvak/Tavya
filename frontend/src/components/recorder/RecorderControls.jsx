import { Download, Mic, Pause, Play, RotateCcw, Square, Trash2 } from 'lucide-react';
import Button from '../ui/Button';

export default function RecorderControls({
  status,
  isSupported,
  hasRecording,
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
          disabled={!isSupported}
        >
          Start Recording
        </Button>
      </div>
    );
  }

  if (status === 'recording') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="secondary" size="lg" leftIcon={Pause} onClick={onPause}>
          Pause
        </Button>
        <Button variant="danger" size="lg" leftIcon={Square} onClick={onStop}>
          Stop Recording
        </Button>
      </div>
    );
  }

  if (status === 'paused') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="primary" size="lg" leftIcon={Play} onClick={onResume}>
          Resume
        </Button>
        <Button variant="danger" size="lg" leftIcon={Square} onClick={onStop}>
          Stop Recording
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Button
        variant="secondary"
        size="md"
        leftIcon={RotateCcw}
        onClick={onStart}
        disabled={!isSupported}
      >
        Re-record
      </Button>
      <Button
        variant="primary"
        size="md"
        leftIcon={Download}
        onClick={onDownload}
        disabled={!hasRecording}
      >
        Download Recording
      </Button>
      <Button
        variant="danger"
        size="md"
        leftIcon={Trash2}
        onClick={onDelete}
        disabled={!hasRecording}
      >
        Delete
      </Button>
    </div>
  );
}
