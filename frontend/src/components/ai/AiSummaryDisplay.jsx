import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  Circle,
  Copy,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { copyTextToClipboard } from '../../lib/aiFormatting';
import { useToast } from '../ui/Toast';

export default function AiSummaryDisplay({ data }) {
  const { showToast } = useToast();
  const [checkedItems, setCheckedItems] = useState({});

  useEffect(() => {
    setCheckedItems({});
  }, [data]);

  const summaryText = String(data?.summary || '').trim();
  const keyPoints = Array.isArray(data?.key_points)
    ? data.key_points.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
  const actionItems = Array.isArray(data?.action_items)
    ? data.action_items.map((item) => String(item || '').trim()).filter(Boolean)
    : [];

  const completedCount = actionItems.reduce(
    (count, _, idx) => (checkedItems[idx] ? count + 1 : count),
    0
  );

  const handleToggleChecklistItem = (idx) => {
    setCheckedItems((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleCopyActionItems = async () => {
    if (actionItems.length === 0) return;
    const ok = await copyTextToClipboard(
      actionItems.map((item) => `- ${item}`).join('\n')
    );
    showToast(
      ok
        ? {
            title: 'Action items copied',
            message: `${actionItems.length} item(s) copied to clipboard.`,
            variant: 'success',
          }
        : {
            title: 'Copy failed',
            message: 'Clipboard access was blocked by the browser.',
            variant: 'error',
          }
    );
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <Sparkles
            size={14}
            strokeWidth={1.75}
            className="text-accent"
            aria-hidden="true"
          />
          <span>Summary</span>
        </div>
        <div className="rounded-2xl border border-border bg-paper/70 p-4">
          {summaryText ? (
            <p className="text-sm leading-[1.7] text-ink whitespace-pre-wrap break-words">
              {summaryText}
            </p>
          ) : (
            <p className="text-sm italic text-ink-muted">No summary returned.</p>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <ListChecks
            size={14}
            strokeWidth={1.75}
            className="text-ink-secondary"
            aria-hidden="true"
          />
          <span>Key Points ({keyPoints.length})</span>
        </div>
        {keyPoints.length > 0 ? (
          <ul className="space-y-2 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            {keyPoints.map((point, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm text-ink-secondary leading-relaxed"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                />
                <span className="break-words">{point}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-sunken/40 px-4 py-3 text-xs italic text-ink-muted">
            No key points were extracted.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            <CheckSquare
              size={14}
              strokeWidth={1.75}
              className="text-success"
              aria-hidden="true"
            />
            <span>
              Action Items ({completedCount}/{actionItems.length})
            </span>
          </div>

          {actionItems.length > 0 ? (
            <button
              type="button"
              onClick={handleCopyActionItems}
              className="inline-flex items-center gap-1 text-xs text-ink-secondary hover:text-ink transition-[color] duration-150 cursor-pointer"
            >
              <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>Copy list</span>
            </button>
          ) : null}
        </div>
        {actionItems.length > 0 ? (
          <div className="space-y-2 rounded-2xl border border-sage-border bg-sage-soft/40 p-4">
            <ul className="space-y-2">
              {actionItems.map((item, index) => {
                const isDone = Boolean(checkedItems[index]);
                return (
                  <li key={index}>
                    <button
                      type="button"
                      onClick={() => handleToggleChecklistItem(index)}
                      aria-pressed={isDone}
                      className="w-full flex items-start gap-2.5 text-left text-sm leading-relaxed rounded-lg px-1.5 py-1 hover:bg-surface/60 transition-[background-color] duration-150 cursor-pointer"
                    >
                      {isDone ? (
                        <CheckCircle2
                          size={16}
                          strokeWidth={1.75}
                          className="mt-0.5 text-success shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          size={16}
                          strokeWidth={1.75}
                          className="mt-0.5 text-ink-muted shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={[
                          'break-words',
                          isDone
                            ? 'line-through text-ink-muted'
                            : 'text-ink-secondary',
                        ].join(' ')}
                      >
                        {item}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="text-[11px] text-ink-muted pt-1 border-t border-sage-border/60">
              Temporary session checklist — use the Action Items tool to save
              tasks permanently.
            </p>
          </div>
        ) : (
          <p className="rounded-xl border border-border bg-sunken/40 px-4 py-3 text-xs italic text-ink-muted">
            No action items identified.
          </p>
        )}
      </section>
    </div>
  );
}
