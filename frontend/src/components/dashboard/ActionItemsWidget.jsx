import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ListTodo,
  Sparkles,
} from 'lucide-react';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { CountBadge, Pill } from '../ui/Badge';
import EmptyState from '../ui/EmptyState';

const PRIORITY_PILL = {
  high: { label: 'High', variant: 'danger' },
  medium: { label: 'Medium', variant: 'warning' },
  low: { label: 'Low', variant: 'neutral' },
};

export default function ActionItemsWidget({
  actionItems = [],
  available = true,
  updatingIds = {},
  onToggleStatus,
}) {
  const openItems = actionItems.filter((item) => item?.status !== 'completed');
  const visibleItems = openItems.slice(0, 5);

  return (
    <section aria-labelledby="dashboard-action-items-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2
            id="dashboard-action-items-heading"
            className="type-section-title text-ink"
          >
            Action items
          </h2>
          {available ? (
            <CountBadge>{openItems.length} open</CountBadge>
          ) : null}
        </div>

        <Link
          to="/ai-workspace?tool=action_items"
          className="inline-flex items-center gap-1 type-link text-accent hover:text-accent-hover transition-[color] duration-150 rounded"
        >
          <span>Manage</span>
          <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      {!available ? (
        <Card variant="standard" className="text-center py-6">
          <p className="type-caption">
            Action items could not be loaded right now.
          </p>
        </Card>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          compact
          icon={ListTodo}
          title="No open action items"
          description="Extract tasks from any note or recording transcript in the AI Workspace."
          action={
            <Link to="/ai-workspace?tool=action_items">
              <Button variant="secondary" size="sm" leftIcon={Sparkles}>
                Open AI Workspace
              </Button>
            </Link>
          }
        />
      ) : (
        <Card
          variant="standard"
          className="!p-0 divide-y divide-border overflow-hidden"
        >
          {visibleItems.map((item) => {
            const priorityMeta =
              PRIORITY_PILL[item?.priority] || PRIORITY_PILL.medium;
            const isUpdating = Boolean(updatingIds[item.id]);
            const sourceHref = item?.recording_id
              ? `/recordings/${item.recording_id}`
              : item?.note_id
              ? `/notes/${item.note_id}`
              : null;

            return (
              <div
                key={item.id}
                className="px-4 py-3.5 flex items-start justify-between gap-3 hover:bg-sunken/45 transition-[background-color] duration-150"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => onToggleStatus?.(item)}
                    aria-label={`Mark "${item.task}" as completed`}
                    className="mt-0.5 p-0.5 rounded-full text-ink-muted hover:text-accent disabled:opacity-50 cursor-pointer shrink-0 transition-[color] duration-150"
                  >
                    {item.status === 'completed' ? (
                      <CheckCircle2
                        size={18}
                        strokeWidth={1.9}
                        className="text-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle size={18} strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 space-y-1">
                    <p className="type-card-title text-ink break-words">
                      {item.task}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 type-caption">
                      {item.assignee ? <span>{item.assignee}</span> : null}
                      {item.deadline ? (
                        <span className="tabular-nums">{item.deadline}</span>
                      ) : null}
                      {sourceHref ? (
                        <Link
                          to={sourceHref}
                          className="text-accent hover:text-accent-hover underline underline-offset-2"
                        >
                          Source
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>

                <Pill variant={priorityMeta.variant} dot className="shrink-0">
                  {priorityMeta.label}
                </Pill>
              </div>
            );
          })}
        </Card>
      )}
    </section>
  );
}
