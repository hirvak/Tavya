import { ArrowRight } from 'lucide-react';
import { formatDetailedDate, formatNoteDate } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import Card from '../ui/Card';

const ACTION_META = {
  USER_PROMOTED_TO_ADMIN: {
    label: 'Promoted to Admin',
    variant: 'ai',
  },
  USER_DEMOTED_TO_USER: {
    label: 'Changed to User',
    variant: 'warning',
  },
  ACCOUNT_DEACTIVATED: {
    label: 'Account Deactivated',
    variant: 'danger',
  },
  ACCOUNT_REACTIVATED: {
    label: 'Account Reactivated',
    variant: 'success',
  },
};

function getActionMeta(action) {
  return (
    ACTION_META[action] || {
      label: action || 'Admin Action',
      variant: 'neutral',
    }
  );
}

function renderUserCell(summary, fallbackId, emptyLabel) {
  if (!summary) {
    return (
      <div className="min-w-0">
        <p className="type-label text-ink-secondary">
          {fallbackId ? `User #${fallbackId}` : emptyLabel}
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="type-label text-ink truncate">{summary.name}</span>
        {summary.is_active === false ? (
          <Badge variant="neutral">Inactive</Badge>
        ) : null}
      </div>
      <p className="type-caption text-ink-secondary truncate">
        {summary.email}
      </p>
    </div>
  );
}

function renderChangeDetail(log) {
  if (!log.previous_value && !log.new_value) {
    return <span className="type-caption text-ink-muted">—</span>;
  }

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      {log.previous_value ? (
        <span className="type-mono px-2 py-0.5 rounded-md bg-sunken border border-border text-ink-secondary">
          {log.previous_value}
        </span>
      ) : null}
      {log.previous_value && log.new_value ? (
        <ArrowRight
          size={13}
          strokeWidth={1.85}
          className="text-ink-muted shrink-0"
          aria-hidden="true"
        />
      ) : null}
      {log.new_value ? (
        <span className="type-mono px-2 py-0.5 rounded-md bg-accent-soft border border-accent/25 text-accent-hover">
          {log.new_value}
        </span>
      ) : null}
    </div>
  );
}

export default function AuditLogTable({ logs = [] }) {
  return (
    <>
      {/* Desktop table */}
      <Card className="hidden lg:block p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-sunken/60">
                <th scope="col" className="py-3 px-5 type-eyebrow text-ink-muted">
                  Timestamp
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Admin Actor
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Action
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Target User
                </th>
                <th scope="col" className="py-3 px-5 type-eyebrow text-ink-muted">
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.map((log) => {
                const meta = getActionMeta(log.action);
                return (
                  <tr
                    key={log.id}
                    className="hover:bg-sunken/40 transition-[background-color] duration-150"
                  >
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <p className="type-body-sm text-ink tabular-nums">
                          {formatDetailedDate(log.created_at)}
                        </p>
                        <p className="type-caption text-ink-muted">
                          {formatNoteDate(log.created_at)}
                        </p>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 max-w-[220px]">
                      {renderUserCell(
                        log.actor,
                        log.actor_user_id,
                        'Unknown admin'
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge variant={meta.variant} dot>
                        {meta.label}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4 max-w-[220px]">
                      {renderUserCell(
                        log.target_user,
                        log.target_user_id,
                        '—'
                      )}
                    </td>

                    <td className="py-3.5 px-5 whitespace-nowrap">
                      {renderChangeDetail(log)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile & tablet stacked cards */}
      <div className="lg:hidden space-y-3">
        {logs.map((log) => {
          const meta = getActionMeta(log.action);
          return (
            <Card key={log.id} variant="list" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant={meta.variant} dot>
                  {meta.label}
                </Badge>
                <span className="type-caption text-ink-muted tabular-nums">
                  {formatDetailedDate(log.created_at)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border/70">
                <div className="min-w-0">
                  <p className="type-eyebrow text-ink-muted mb-1">Admin Actor</p>
                  {renderUserCell(
                    log.actor,
                    log.actor_user_id,
                    'Unknown admin'
                  )}
                </div>

                <div className="min-w-0">
                  <p className="type-eyebrow text-ink-muted mb-1">Target User</p>
                  {renderUserCell(log.target_user, log.target_user_id, '—')}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                <span className="type-caption text-ink-muted">Change</span>
                {renderChangeDetail(log)}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
