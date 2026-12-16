import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckSquare,
  Save,
} from 'lucide-react';
import { saveActionItem } from '../../api/actionItems';
import { extractAiApiError } from '../../api/aiWorkspace';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { ActionItemMetadata } from './ActionItemMeta';

function parseTargetValue(raw) {
  if (!raw || typeof raw !== 'string') return { note_id: null, recording_id: null };
  const [kind, idStr] = raw.split(':');
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) {
    return { note_id: null, recording_id: null };
  }
  if (kind === 'note') return { note_id: id, recording_id: null };
  if (kind === 'recording') return { note_id: null, recording_id: id };
  return { note_id: null, recording_id: null };
}

export default function ExtractedActionItemsList({
  extractionResult,
  sourceLabel = '',
  notesCatalog = [],
  recordingsCatalog = [],
  onItemSaved,
  onRetry,
}) {
  const { showToast } = useToast();

  const [savingIndices, setSavingIndices] = useState({});
  const [savedIndices, setSavedIndices] = useState({});
  const [itemErrors, setItemErrors] = useState({});
  const [manualTargets, setManualTargets] = useState({});

  const savingRef = useRef(new Set());

  useEffect(() => {
    setSavingIndices({});
    setSavedIndices({});
    setItemErrors({});
    setManualTargets({});
    savingRef.current = new Set();
  }, [extractionResult]);

  if (!extractionResult) return null;

  const items = Array.isArray(extractionResult.action_items)
    ? extractionResult.action_items
    : [];

  if (items.length === 0) {
    return (
      <section aria-label="Extracted action items" className="animate-studio-fade">
        <EmptyState
          icon={CheckSquare}
          title="No action items found"
          description="No concrete tasks or follow-up actions were detected in the supplied content."
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Extract Again
              </Button>
            ) : null
          }
        />
      </section>
    );
  }

  const handleSaveItem = async (item, idx) => {
    if (savingRef.current.has(idx) || savedIndices[idx]) return;

    let noteId = item?.note_id ?? null;
    let recordingId = item?.recording_id ?? null;

    if (noteId === null && recordingId === null) {
      const parsed = parseTargetValue(manualTargets[idx]);
      noteId = parsed.note_id;
      recordingId = parsed.recording_id;
    }

    if (noteId === null && recordingId === null) {
      setItemErrors((prev) => ({
        ...prev,
        [idx]: 'Select a Note or Recording to link this item before saving.',
      }));
      return;
    }

    savingRef.current.add(idx);
    setSavingIndices((prev) => ({ ...prev, [idx]: true }));
    setItemErrors((prev) => ({ ...prev, [idx]: '' }));

    try {
      const saved = await saveActionItem({
        ...item,
        note_id: noteId,
        recording_id: recordingId,
      });

      setSavedIndices((prev) => ({ ...prev, [idx]: saved.id }));
      onItemSaved?.(saved);
      showToast({
        title: 'Action item saved',
        message: `'${saved.task}' was added to Saved Action Items.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = extractAiApiError(
        err,
        'Unable to save action item right now.'
      );
      setItemErrors((prev) => ({ ...prev, [idx]: message }));
      showToast({
        title: 'Could not save action item',
        message,
        variant: 'error',
      });
    } finally {
      savingRef.current.delete(idx);
      setSavingIndices((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const notesById = new Map(notesCatalog.map((n) => [n.id, n.title]));
  const recordingsById = new Map(recordingsCatalog.map((r) => [r.id, r.title]));

  return (
    <section
      aria-label="Extracted action items"
      className="bg-surface border border-border rounded-[16px] p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4 animate-studio-fade"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ai" dot>Extracted Action Items</Badge>
          {sourceLabel ? <Badge variant="neutral">{sourceLabel}</Badge> : null}
          <Badge variant="neutral">
            {items.length} {items.length === 1 ? 'task' : 'tasks'}
          </Badge>
        </div>
        <span className="text-xs text-ink-muted">
          Review extracted tasks and save the ones you want to track.
        </span>
      </div>

      <ul className="space-y-3">
        {items.map((item, idx) => {
          const isSaving = Boolean(savingIndices[idx]);
          const isSaved = Boolean(savedIndices[idx]);
          const hasEmbeddedSource =
            item?.note_id != null || item?.recording_id != null;
          const errorMsg = itemErrors[idx];

          return (
            <li
              key={idx}
              className="rounded-xl border border-border bg-paper/55 p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <p className="text-sm sm:text-base font-medium text-ink leading-snug break-words">
                  {item.task}
                </p>

                <div className="flex items-center gap-2 shrink-0">
                  {isSaved ? (
                    <Badge variant="success">
                      <BookmarkCheck
                        size={12}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Saved</span>
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={Save}
                      loading={isSaving}
                      onClick={() => handleSaveItem(item, idx)}
                    >
                      Save
                    </Button>
                  )}
                </div>
              </div>

              <ActionItemMetadata
                item={item}
                noteTitle={item?.note_id ? notesById.get(item.note_id) || '' : ''}
                recordingTitle={
                  item?.recording_id
                    ? recordingsById.get(item.recording_id) || ''
                    : ''
                }
              />

              {!hasEmbeddedSource && !isSaved ? (
                <div className="pt-2 border-t border-border/70 flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                  <label
                    htmlFor={`action-item-target-${idx}`}
                    className="text-ink-secondary font-medium shrink-0"
                  >
                    Link to source to save:
                  </label>
                  <select
                    id={`action-item-target-${idx}`}
                    value={manualTargets[idx] || ''}
                    disabled={isSaving}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualTargets((prev) => ({ ...prev, [idx]: val }));
                      if (errorMsg) {
                        setItemErrors((prev) => ({ ...prev, [idx]: '' }));
                      }
                    }}
                    className="flex-1 h-8 bg-surface text-ink text-xs rounded-lg border border-border px-2.5 focus:border-accent"
                  >
                    <option value="">Choose a Note or Recording…</option>
                    {notesCatalog.length > 0 ? (
                      <optgroup label="My Notes">
                        {notesCatalog.map((note) => (
                          <option key={`n-${note.id}`} value={`note:${note.id}`}>
                            Note: {note.title || `Untitled #${note.id}`}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {recordingsCatalog.length > 0 ? (
                      <optgroup label="Audio Library">
                        {recordingsCatalog.map((rec) => (
                          <option
                            key={`r-${rec.id}`}
                            value={`recording:${rec.id}`}
                          >
                            Recording: {rec.title || `Recording #${rec.id}`}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                </div>
              ) : null}

              {errorMsg ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-danger"
                >
                  <AlertCircle
                    size={14}
                    strokeWidth={1.75}
                    className="shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
