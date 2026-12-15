import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  UploadCloud,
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
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';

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
    <section
      aria-label="Save recording to library"
      className="bg-surface border border-border rounded-xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="font-serif text-lg font-semibold text-ink">
            Save to Audio Library
          </h2>
          <p className="text-xs text-ink-secondary">
            Name your recording and save it permanently to play back or
            transcribe anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={formatCheck.valid ? 'neutral' : 'danger'}>
            {formatBadgeText}
          </Badge>
          <Badge variant={exceedsMaxSize ? 'danger' : 'neutral'}>
            {formatFileSize(recording.sizeBytes)}
          </Badge>
          <Badge variant="neutral">
            {formatDurationMs(recording.durationMs)}
          </Badge>
        </div>
      </div>

      {blockingReason ? (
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
          <p className="text-sm text-danger">{blockingReason}</p>
        </div>
      ) : null}

      {savedRecording ? (
        <div className="space-y-4">
          <div className="bg-success/10 border border-success/30 rounded-lg p-4 flex items-start gap-3">
            <CheckCircle2
              size={18}
              strokeWidth={1.75}
              className="text-success shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-medium text-ink">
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
              className="bg-danger/10 border border-danger/30 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  size={18}
                  strokeWidth={1.75}
                  className="text-danger shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-ink">
                    Recording saved, but transcription could not start
                  </p>
                  <p className="text-xs text-danger">{transcriptionError}</p>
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

          <div className="rounded-lg border border-border bg-sunken/70 p-3.5 space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="recorder-transcription-language"
                className="block text-xs font-medium text-ink"
              >
                Spoken language (when starting transcription)
              </label>
              <select
                id="recorder-transcription-language"
                value={transcriptionLanguage}
                onChange={(e) => onTranscriptionLanguageChange?.(e.target.value)}
                disabled={isBusy || !canUpload}
                className="w-full h-9 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent transition-[border-color] duration-150 ease-in-out disabled:bg-sunken disabled:text-ink-muted"
              >
                {TRANSCRIPTION_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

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
            <div className="space-y-1.5" aria-live="polite">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>
                  {saveAction === 'transcribe'
                    ? 'Uploading recording and queuing transcription...'
                    : 'Uploading recording to your library...'}
                </span>
                <span className="font-mono tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full bg-sunken border border-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.max(4, uploadProgress)}%` }}
                />
              </div>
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
            >
              {saveAction === 'save'
                ? uploadProgress > 0
                  ? `Saving ${uploadProgress}%`
                  : 'Saving...'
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
            >
              {saveAction === 'transcribe'
                ? uploadProgress > 0 && uploadProgress < 100
                  ? `Uploading ${uploadProgress}%`
                  : 'Starting Transcription...'
                : 'Save & Transcribe'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
