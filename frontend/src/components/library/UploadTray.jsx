import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Loader2,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import { formatFileSize } from '../../lib/audio';
import Badge, { Pill } from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Tooltip from '../ui/Tooltip';

export default function UploadTray({
  items = [],
  onCancelItem,
  onRetryItem,
  onDismissItem,
  onClearCompleted,
}) {
  if (!Array.isArray(items) || items.length === 0) return null;

  const uploadingCount = items.filter((item) => item.status === 'uploading').length;
  const completedCount = items.filter((item) => item.status === 'completed').length;
  const failedCount = items.filter(
    (item) => item.status === 'error' || item.status === 'canceled'
  ).length;

  return (
    <Card
      as="section"
      variant="standard"
      aria-label="Audio upload queue"
      aria-live="polite"
      className="!p-4 sm:!p-5 space-y-3 animate-studio-fade"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <UploadCloud
            size={17}
            strokeWidth={1.75}
            className="text-accent shrink-0"
            aria-hidden="true"
          />
          <h2 className="font-sans text-sm font-semibold text-ink">Uploads</h2>
          {uploadingCount > 0 ? (
            <Pill variant="accent">{uploadingCount} uploading</Pill>
          ) : null}
          {completedCount > 0 ? (
            <Pill variant="success">{completedCount} completed</Pill>
          ) : null}
          {failedCount > 0 ? (
            <Badge variant="danger">{failedCount} incomplete</Badge>
          ) : null}
        </div>

        {completedCount > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClearCompleted}
          >
            Clear completed
          </Button>
        ) : null}
      </div>

      <ul className="space-y-2.5">
        {items.map((item) => {
          const isUploading = item.status === 'uploading';
          const isCompleted = item.status === 'completed';
          const isCanceled = item.status === 'canceled';
          const isError = item.status === 'error';

          return (
            <li
              key={item.id}
              className="rounded-xl border border-border bg-sunken/55 px-3.5 py-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {isUploading ? (
                    <Loader2
                      size={16}
                      strokeWidth={1.75}
                      className="animate-spin text-accent shrink-0"
                      aria-hidden="true"
                    />
                  ) : isCompleted ? (
                    <CheckCircle2
                      size={16}
                      strokeWidth={1.75}
                      className="text-success-ink shrink-0"
                      aria-hidden="true"
                    />
                  ) : isCanceled ? (
                    <Ban
                      size={16}
                      strokeWidth={1.75}
                      className="text-ink-muted shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      size={16}
                      strokeWidth={1.75}
                      className="text-danger-ink shrink-0"
                      aria-hidden="true"
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="type-label text-ink truncate">
                      {item.title || item.file?.name || 'Audio file'}
                    </p>
                    <p className="type-caption">
                      <span className="type-mono text-ink-secondary">
                        {formatFileSize(item.sizeBytes)}
                      </span>
                      {isCompleted ? ' · Added to library' : ''}
                      {isCanceled ? ' · Canceled' : ''}
                      {isError && item.error ? ` · ${item.error}` : ''}
                    </p>
                  </div>
                </div>

              <div className="flex items-center gap-1.5 shrink-0">
                  {isUploading ? (
                    <>
                      <span className="type-caption tabular-nums text-ink-secondary mr-1">
                        {item.progress}%
                      </span>
                      <Tooltip content="Cancel upload" align="end">
                        <button
                          type="button"
                          onClick={() => onCancelItem?.(item.id)}
                          aria-label={`Cancel upload of ${item.title}`}
                          className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 cursor-pointer"
                        >
                          <X size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </Tooltip>
                    </>
                  ) : null}

                  {isError || isCanceled ? (
                    <Tooltip content="Retry upload from start">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={RotateCcw}
                        onClick={() => onRetryItem?.(item.id)}
                      >
                        Retry
                      </Button>
                    </Tooltip>
                  ) : null}

                  {!isUploading ? (
                    <Tooltip content="Dismiss" align="end">
                      <button
                        type="button"
                        onClick={() => onDismissItem?.(item.id)}
                        aria-label={`Dismiss ${item.title}`}
                        className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-[color,background-color] duration-150 cursor-pointer"
                      >
                        <X size={15} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </Tooltip>
                  ) : null}
                </div>
              </div>

              {isUploading ? (
                <div className="h-1.5 w-full bg-surface border border-border rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-150 ease-out motion-reduce:transition-none"
                    style={{ width: `${Math.max(4, item.progress)}%` }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
