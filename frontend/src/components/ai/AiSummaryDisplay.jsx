import { CheckSquare, ListChecks, Sparkles } from 'lucide-react';

export default function AiSummaryDisplay({ data }) {
  const summaryText = String(data?.summary || '').trim();
  const keyPoints = Array.isArray(data?.key_points)
    ? data.key_points.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
  const actionItems = Array.isArray(data?.action_items)
    ? data.action_items.map((item) => String(item || '').trim()).filter(Boolean)
    : [];

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <Sparkles size={14} strokeWidth={1.75} className="text-accent" aria-hidden="true" />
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
          <ListChecks size={14} strokeWidth={1.75} className="text-ink-secondary" aria-hidden="true" />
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
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
          <CheckSquare size={14} strokeWidth={1.75} className="text-success" aria-hidden="true" />
          <span>Action Items ({actionItems.length})</span>
        </div>
        {actionItems.length > 0 ? (
          <ul className="space-y-2 rounded-2xl border border-sage-border bg-sage-soft/40 p-4">
            {actionItems.map((item, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm text-ink-secondary leading-relaxed"
              >
                <CheckSquare
                  size={15}
                  strokeWidth={1.75}
                  className="mt-0.5 text-success shrink-0"
                  aria-hidden="true"
                />
                <span className="break-words">{item}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-sunken/40 px-4 py-3 text-xs italic text-ink-muted">
            No action items identified.
          </p>
        )}
      </section>
    </div>
  );
}
