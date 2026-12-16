import {
  Download,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const STAGE_GHOST_CLASS =
  '!text-studio-ink hover:!bg-studio-hover border border-studio-border bg-surface/80';

export default function RecorderControls({
  status,
  isSupported,
  hasRecording,
  isBusy = false,
  supportsPause = true,
  onStart,
  onPause,
  onResume,
  onStop,
  onCancel,
  onDownload,
  onDelete,
}) {
  if (status === 'idle') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <Tooltip content="Start microphone capture" shortcut="Space">
          <Button
            variant="record"
            size="lg"
            leftIcon={Mic}
            onClick={onStart}
            disabled={!isSupported || isBusy}
            className="w-full sm:w-auto min-h-12 rounded-full px-8 shadow-[var(--shadow-card-hover)]"
          >
            Start Recording
          </Button>
        </Tooltip>
      </div>
    );
  }

  if (status === 'requesting') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <Button
          variant="secondary"
          size="lg"
          loading
          disabled
          className="w-full sm:w-auto min-h-[48px] rounded-full px-7"
        >
          Requesting microphone…
        </Button>
      </div>
    );
  }

  if (status === 'recording') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
        {supportsPause ? (
          <Tooltip content="Pause recording" shortcut="Space">
            <Button
              variant="secondary"
              size="lg"
              leftIcon={Pause}
              onClick={onPause}
              className="flex-1 sm:flex-none min-h-[48px] rounded-full px-6"
            >
              Pause
            </Button>
          </Tooltip>
        ) : null}
        <Tooltip content="Stop & review" shortcut="S">
          <Button
            variant="record"
            size="lg"
            leftIcon={Square}
            onClick={onStop}
            className="flex-1 sm:flex-none min-h-12 rounded-full px-7"
          >
            Stop Recording
          </Button>
        </Tooltip>
        <Tooltip content="Discard this active session" shortcut="Esc">
          <Button
            variant="ghost"
            size="lg"
            leftIcon={X}
            onClick={onCancel}
            className={`w-full sm:w-auto min-h-[48px] rounded-full px-5 ${STAGE_GHOST_CLASS}`}
          >
            Cancel
          </Button>
        </Tooltip>
      </div>
    );
  }

  if (status === 'paused') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
        <Tooltip content="Resume recording" shortcut="Space">
          <Button
            variant="record"
            size="lg"
            leftIcon={Play}
            onClick={onResume}
            className="flex-1 sm:flex-none min-h-12 rounded-full px-7"
          >
            Resume
          </Button>
        </Tooltip>
        <Tooltip content="Stop & review" shortcut="S">
          <Button
            variant="secondary"
            size="lg"
            leftIcon={Square}
            onClick={onStop}
            className="flex-1 sm:flex-none min-h-[48px] rounded-full px-6"
          >
            Stop Recording
          </Button>
        </Tooltip>
        <Tooltip content="Discard this active session" shortcut="Esc">
          <Button
            variant="ghost"
            size="lg"
            leftIcon={X}
            onClick={onCancel}
            className={`w-full sm:w-auto min-h-[48px] rounded-full px-5 ${STAGE_GHOST_CLASS}`}
          >
            Cancel
          </Button>
        </Tooltip>
      </div>
    );
  }

  if (status === 'stopping') {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        <Button
          variant="secondary"
          size="lg"
          loading
          disabled
          className="w-full sm:w-auto min-h-[48px] rounded-full px-7"
        >
          Finalizing recording…
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1">
      <Button
        variant="record"
        size="md"
        leftIcon={RotateCcw}
        onClick={onStart}
        disabled={!isSupported || isBusy}
        className="min-h-[44px] sm:min-h-[40px] rounded-full px-5"
      >
        Re-record
      </Button>
      <Button
        variant="primary"
        size="md"
        leftIcon={Download}
        onClick={onDownload}
        disabled={!hasRecording || isBusy}
        className="min-h-[44px] sm:min-h-[40px] rounded-full px-5"
      >
        Download Recording
      </Button>
      <Button
        variant="ghost"
        size="md"
        leftIcon={Trash2}
        onClick={onDelete}
        disabled={!hasRecording || isBusy}
        className={`min-h-[44px] sm:min-h-[40px] rounded-full px-4 ${STAGE_GHOST_CLASS}`}
      >
        Delete
      </Button>
    </div>
  );
}
