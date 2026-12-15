import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  ListTodo,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  deleteActionItem,
  updateActionItemStatus,
} from '../../api/actionItems';
import { extractAiApiError } from '../../api/aiWorkspace';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Modal from '../ui/Modal';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';
import { ActionItemMetadata } from './ActionItemMeta';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
];

export default function SavedActionItemsSection({
  items = [],
  loading = false,
  error = '',
  notesById = new Map(),
  recordingsById = new Map(),
  onRefresh,
  onStatusUpdated,
  onDeleted,
}) {
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState('all');
  const [togglingIds, setTogglingIds] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const togglingRef = useRef(new Set());
  const deletingRef = useRef(false);

  const counts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (const item of items) {
      if (item.status === 'completed') completed += 1;
      else pending += 1;
    }
    return { all: items.length, pending, completed };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const handleToggleStatus = async (item) => {
    if (!item?.id || togglingRef.current.has(item.id)) return;

    const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
    togglingRef.current.add(item.id);
    setTogglingIds((prev) => ({ ...prev, [item.id]: true }));

    try {
      const updated = await updateActionItemStatus(item.id, nextStatus);
      onStatusUpdated?.(updated);
      showToast({
        title:
          nextStatus === 'completed'
            ? 'Action item completed'
            : 'Marked as pending',
        message: updated.task,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Status update failed',
        message: extractAiApiError(
          err,
          'Could not update action item status right now.'
        ),
        variant: 'error',
      });
    } finally {
      togglingRef.current.delete(item.id);
      setTogglingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.id || deletingRef.current) return;

    deletingRef.current = true;
    setIsDeleting(true);

    try {
      await deleteActionItem(deleteTarget.id);
      const removedId = deleteTarget.id;
      const removedTask = deleteTarget.task;
      setDeleteTarget(null);
      onDeleted?.(removedId);
      showToast({
        title: 'Action item deleted',
        message: `'${removedTask}' was removed.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Could not delete action item',
        message: extractAiApiError(
          err,
          'Unable to delete action item right now.'
        ),
        variant: 'error',
      });
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="saved-action-items-heading"
      className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="saved-action-items-heading"
              className="font-serif text-xl font-semibold text-ink"
            >
              Saved Action Items
            </h2>
            <Badge variant="neutral">{counts.pending} pending</Badge>
            {counts.completed > 0 ? (
              <Badge variant="success">{counts.completed} completed</Badge>
            ) : null}
          </div>
          <p className="text-xs text-ink-secondary">
            Persistent tasks saved from your notes and recording transcripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter saved action items"
            className="inline-flex items-center rounded-lg border border-border bg-sunken p-0.5"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(opt.value)}
                  className={[
                    'px-2.5 py-1 rounded-md text-xs font-medium transition-[color,background-color] duration-150 cursor-pointer',
                    active
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  {opt.label} ({counts[opt.value]})
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={RefreshCw}
            onClick={onRefresh}
            disabled={loading}
          >
            Refresh
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading saved action items">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/35 bg-danger/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-danger">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={RefreshCw}
            onClick={onRefresh}
          >
            Retry
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title={
            items.length === 0
              ? 'No saved action items yet'
              : `No ${statusFilter} action items`
          }
          description={
            items.length === 0
              ? 'Use the Action Items tool above to extract tasks from a note, recording, or pasted text and save the ones you want to track.'
              : 'Switch the status filter above to view your other saved tasks.'
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredItems.map((item) => {
            const isCompleted = item.status === 'completed';
            const isToggling = Boolean(togglingIds[item.id]);

            return (
              <li
                key={item.id}
                className={[
                  'rounded-2xl border p-4 space-y-3 transition-[background-color,border-color] duration-150',
                  isCompleted
                    ? 'border-border bg-sunken/45'
                    : 'border-border bg-paper/65',
                ].join(' ')}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => handleToggleStatus(item)}
                      aria-label={
                        isCompleted
                          ? `Mark '${item.task}' as pending`
                          : `Mark '${item.task}' as completed`
                      }
                      title={
                        isCompleted ? 'Mark as pending' : 'Mark as completed'
                      }
                      className={[
                        'mt-0.5 p-1 rounded-lg transition-[color,background-color] duration-150 cursor-pointer shrink-0',
                        'disabled:opacity-50 disabled:cursor-not-allowed',
                        isCompleted
                          ? 'text-success hover:bg-success/10'
                          : 'text-ink-muted hover:text-accent hover:bg-sunken',
                      ].join(' ')}
                    >
                      {isCompleted ? (
                        <CheckCircle2
                          size={20}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          size={20}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    <div className="space-y-1 min-w-0 flex-1">
                      <p
                        className={[
                          'text-sm sm:text-base font-medium leading-snug break-words',
                          isCompleted
                            ? 'line-through text-ink-muted'
                            : 'text-ink',
                        ].join(' ')}
                      >
                        {item.task}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant={isCompleted ? 'success' : 'neutral'}>
                      {isCompleted ? 'Completed' : 'Pending'}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isToggling}
                      onClick={() => handleToggleStatus(item)}
                    >
                      {isCompleted ? 'Reopen' : 'Complete'}
                    </Button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete '${item.task}'`}
                      title="Delete action item"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 cursor-pointer"
                    >
                      <Trash2
                        size={17}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                <ActionItemMetadata
                  item={item}
                  noteTitle={
                    item?.note_id ? notesById.get(item.note_id) || '' : ''
                  }
                  recordingTitle={
                    item?.recording_id
                      ? recordingsById.get(item.recording_id) || ''
                      : ''
                  }
                />
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={isDeleting ? undefined : () => setDeleteTarget(null)}
        title="Delete action item?"
        description={
          deleteTarget?.task
            ? `Permanently remove "${deleteTarget.task}" from your saved action items?`
            : 'This action cannot be undone.'
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={handleConfirmDelete}
              loading={isDeleting}
            >
              Delete action item
            </Button>
          </>
        }
      />
    </section>
  );
}
