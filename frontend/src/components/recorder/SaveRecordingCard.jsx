import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  MAX_RECORDING_SIZE_BYTES,
  MAX_RECORDING_SIZE_MB,
  TRANSCRIPTION_LANGUAGE_OPTIONS,
  formatDurationMs,
  formatFileSize,
  getFormatLabel,
  validateRecordingFormat,
} from '../../lib/audio';
import { Pill } from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Input, { Select } from '../ui/Input';

export default function SaveRecordingCard({
  recording,
  title,
  titleError,
  onTitleChange,
  transcriptionLanguage = '',
  onTranscriptionLanguageChange,
  enableDiarization = false,
  onEnableDiarizationChange,
  saveAction,
  uploadProgress,
  saveError,
  savedRecording,
  transcriptionError,
  onSave,
  onSaveAndTranscribe,
  onCancelUpload,
  onRetryTranscription,
  onOpenRecording,
  onOpenLibrary,
}) {
  if (!recording) return null;

  const isEmpty = !recording.blob || recording.sizeBytes <= 0;
  const exceedsMaxSize = recording.sizeBytes > MAX_RECORDING_SIZE_BYTES;
  const formatCheck = validateRecordingFormat(recording.mimeType);
  const canUpload = !isEmpty && !exceedsMaxSize && formatCheck.valid;
  const isUploading = saveAction === 'save' || saveAction === 'transcribe';
  const isRetryingTranscription = saveAction === 'retry-transcription';
  const isBusy = isUploading || isRetryingTranscription;

  const formatBadgeText = formatCheck.extension
    ? `${getFormatLabel(recording.mimeType)} (.${formatCheck.extension})`
    : getFormatLabel(recording.mimeType);

  let blockingReason = '';
  if (isEmpty) {
    blockingReason = 'This recording is empty and cannot be uploaded.';
  } else if (!formatCheck.valid) {
    blockingReason = formatCheck.error;
  } else if (exceedsMaxSize) {
    blockingReason = `This recording (${formatFileSize(
      recording.sizeBytes
    )}) exceeds the ${MAX_RECORDING_SIZE_MB} MB upload limit.`;
  }

  return (
    <Card
      as="section"
      variant="standard"
      aria-label="Save recording to library"
      className="space-y-5 animate-studio-fade"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="type-section-title text-ink">
            Save to Audio Library
          </h2>
          <p className="type-caption text-ink-secondary">
            Name your recording and save it permanently to play back or
            transcribe anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Pill variant={formatCheck.valid ? 'neutral' : 'danger'}>
            {formatBadgeText}
          </Pill>
          <Pill variant={exceedsMaxSize ? 'danger' : 'neutral'}>
            {formatFileSize(recording.sizeBytes)}
          </Pill>
          <Pill variant="neutral">
            {formatDurationMs(recording.durationMs)}
          </Pill>
        </div>
      </div>

      {blockingReason ? (
        <div
          role="alert"
          className="bg-danger/10 border border-danger/30 rounded-xl p-3.5 flex items-start gap-2.5"
        >
          <AlertCircle
            size={18}
            strokeWidth={1.75}
            className="text-danger-ink shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <p className="text-sm text-danger-ink">{blockingReason}</p>
        </div>
      ) : null}

      {savedRecording ? (
        <div className="space-y-4">
          <div className="bg-success-soft border border-success/30 rounded-xl p-4 flex items-start gap-3">
            <CheckCircle2
              size={18}
              strokeWidth={1.75}
              className="text-success-ink shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-ink">
                Saved to Audio Library
              </p>
              <p className="text-xs text-ink-secondary break-words">
                &ldquo;{savedRecording.title}&rdquo; is stored safely in your
                account ({formatDurationMs(Math.round((savedRecording.duration || 0) * 1000))}).
              </p>
            </div>
          </div>

          {transcriptionError ? (
            <div
              role="alert"
              className="bg-danger/10 border border-danger/30 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  size={18}
                  strokeWidth={1.75}
                  className="text-danger-ink shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">
                    Recording saved, but transcription could not start
                  </p>
                  <p className="text-xs text-danger-ink">{transcriptionError}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="primary"
                  size="md"
                  leftIcon={RotateCcw}
                  loading={isRetryingTranscription}
                  disabled={isBusy}
                  onClick={onRetryTranscription}
                >
                  Retry Transcription
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  rightIcon={ArrowRight}
                  disabled={isBusy}
                  onClick={() => onOpenRecording(savedRecording.id)}
                >
                  Open Recording
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="md"
                rightIcon={ArrowRight}
                onClick={() => onOpenRecording(savedRecording.id)}
              >
                Open &amp; Transcribe
              </Button>
              <Button
                variant="secondary"
                size="md"
                leftIcon={AudioLines}
                onClick={onOpenLibrary}
              >
                View Audio Library
              </Button>
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
          className="space-y-4"
        >
          <Input
            label="Recording title"
            value={title}
            maxLength={255}
            placeholder="Enter a title for this recording"
            onChange={(e) => onTitleChange(e.target.value)}
            error={titleError}
            disabled={isBusy || !canUpload}
          />

          <div className="rounded-xl border border-border bg-sunken/70 p-4 space-y-3.5">
            <Select
              id="recorder-transcription-language"
              label="Spoken language (when starting transcription)"
              value={transcriptionLanguage}
              onChange={(e) => onTranscriptionLanguageChange?.(e.target.value)}
              disabled={isBusy || !canUpload}
            >
              {TRANSCRIPTION_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>

            <label
              htmlFor="recorder-enable-diarization"
              className="inline-flex items-start gap-2.5 cursor-pointer select-none"
            >
              <input
                id="recorder-enable-diarization"
                type="checkbox"
                checked={enableDiarization}
                disabled={isBusy || !canUpload}
                onChange={(e) => onEnableDiarizationChange?.(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-border accent-accent cursor-pointer disabled:cursor-not-allowed"
              />
              <span className="text-xs text-ink-secondary leading-relaxed">
                <strong className="font-medium text-ink">
                  Identify speakers (diarization)
                </strong>
                {' — '}
                Optional chunk-scoped speaker labels for multi-speaker audio.
              </span>
            </label>
          </div>

          {saveError ? (
            <div
              role="alert"
              className="bg-danger/10 border border-danger/30 rounded-lg p-3.5 flex items-start gap-2.5"
            >
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                className="text-danger shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-sm text-danger">{saveError}</p>
            </div>
          ) : null}

          {isUploading ? (
            <div className="space-y-2 rounded-xl border border-border bg-sunken/70 p-3.5" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <span>
                  {saveAction === 'transcribe'
                    ? uploadProgress >= 100
                      ? 'Step 2/2: Queuing transcription…'
                      : 'Step 1/2: Uploading recording…'
                    : 'Uploading recording to your library…'}
                </span>
                <span className="type-caption tabular-nums text-ink-secondary">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full bg-surface border border-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent transition-[width] duration-150 ease-out motion-reduce:transition-none"
                  style={{ width: `${Math.max(4, uploadProgress)}%` }}
                />
              </div>
              {typeof onCancelUpload === 'function' ? (
                <div className="flex justify-end pt-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={X}
                    onClick={onCancelUpload}
                  >
                    Cancel Upload
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="submit"
              variant="secondary"
              size="md"
              leftIcon={UploadCloud}
              loading={saveAction === 'save'}
              disabled={!canUpload || isBusy}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0"
            >
              {saveAction === 'save'
                ? uploadProgress > 0
                  ? `Saving ${uploadProgress}%`
                  : 'Saving…'
                : 'Save to Library'}
            </Button>

            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={Sparkles}
              loading={saveAction === 'transcribe'}
              disabled={!canUpload || isBusy}
              onClick={onSaveAndTranscribe}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0"
            >
              {saveAction === 'transcribe'
                ? uploadProgress > 0 && uploadProgress < 100
                  ? `Uploading ${uploadProgress}%`
                  : 'Starting Transcription…'
                : 'Save & Transcribe'}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
