import { Shield, ShieldOff, UserCheck, UserX } from 'lucide-react';
import { formatNoteDate } from '../../lib/formatDate';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import Tooltip from '../ui/Tooltip';

function formatInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatCalendarDate(isoDate) {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function UserActionControls({
  item,
  isSelf,
  isRowBusy,
  onRequestRoleChange,
  onRequestStatusChange,
  fullWidthMobile = false,
}) {
  const nextRole = item.role === 'ADMIN' ? 'USER' : 'ADMIN';
  const nextIsActive = !item.is_active;

  const roleButtonDisabled = isRowBusy || (isSelf && item.role === 'ADMIN');
  const statusButtonDisabled = isRowBusy || (isSelf && item.is_active);

  const roleButton = (
    <Button
      variant={item.role === 'ADMIN' ? 'secondary' : 'primary'}
      size="sm"
      disabled={roleButtonDisabled}
      loading={isRowBusy}
      leftIcon={item.role === 'ADMIN' ? ShieldOff : Shield}
      fullWidth={fullWidthMobile}
      onClick={() => onRequestRoleChange(item, nextRole)}
      aria-label={
        item.role === 'ADMIN'
          ? `Demote ${item.name} to User`
          : `Promote ${item.name} to Admin`
      }
    >
      {item.role === 'ADMIN' ? 'Make User' : 'Make Admin'}
    </Button>
  );

  const statusButton = (
    <Button
      variant={item.is_active ? 'danger' : 'secondary'}
      size="sm"
      disabled={statusButtonDisabled}
      loading={isRowBusy}
      leftIcon={item.is_active ? UserX : UserCheck}
      fullWidth={fullWidthMobile}
      onClick={() => onRequestStatusChange(item, nextIsActive)}
      aria-label={
        item.is_active
          ? `Deactivate ${item.name}`
          : `Activate ${item.name}`
      }
    >
      {item.is_active ? 'Deactivate' : 'Activate'}
    </Button>
  );

  return (
    <div
      className={[
        'flex items-center gap-2',
        fullWidthMobile ? 'grid grid-cols-2 w-full' : 'justify-end flex-wrap',
      ].join(' ')}
    >
      {isSelf && item.role === 'ADMIN' ? (
        <Tooltip content="You cannot remove your own admin role" side="top" align="end">
          <span className={fullWidthMobile ? 'w-full' : 'inline-flex'}>
            {roleButton}
          </span>
        </Tooltip>
      ) : (
        roleButton
      )}

      {isSelf && item.is_active ? (
        <Tooltip content="You cannot deactivate your own account" side="top" align="end">
          <span className={fullWidthMobile ? 'w-full' : 'inline-flex'}>
            {statusButton}
          </span>
        </Tooltip>
      ) : (
        statusButton
      )}
    </div>
  );
}

export default function UserManagementTable({
  users = [],
  currentAdminId = null,
  mutatingUserId = null,
  onRequestRoleChange,
  onRequestStatusChange,
}) {
  return (
    <>
      {/* Desktop table layout */}
      <Card className="hidden md:block p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-sunken/60">
                <th scope="col" className="py-3 px-5 type-eyebrow text-ink-muted">
                  User
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Role
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Status
                </th>
                <th scope="col" className="py-3 px-4 type-eyebrow text-ink-muted">
                  Joined
                </th>
                <th
                  scope="col"
                  className="py-3 px-5 type-eyebrow text-ink-muted text-right"
                >
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((item) => {
                const isSelf = item.id === currentAdminId;
                const isRowBusy = item.id === mutatingUserId;

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-sunken/40 transition-[background-color] duration-150"
                  >
                    <td className="py-3.5 px-5 min-w-[220px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-accent-soft border border-accent/25 text-accent-hover type-label flex items-center justify-center shrink-0">
                          {formatInitials(item.name, item.email)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="type-label text-ink truncate">
                              {item.name}
                            </span>
                            {isSelf ? (
                              <Badge variant="accent">You</Badge>
                            ) : null}
                          </div>
                          <p className="type-caption text-ink-secondary truncate">
                            {item.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge variant={item.role === 'ADMIN' ? 'ai' : 'neutral'}>
                        {item.role}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge
                        variant={item.is_active ? 'success' : 'danger'}
                        dot
                      >
                        {item.is_active ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <p className="type-body-sm text-ink tabular-nums">
                          {formatCalendarDate(item.created_at)}
                        </p>
                        <p className="type-caption text-ink-muted">
                          {formatNoteDate(item.created_at)}
                        </p>
                      </div>
                    </td>

                    <td className="py-3.5 px-5 whitespace-nowrap text-right">
                      <UserActionControls
                        item={item}
                        isSelf={isSelf}
                        isRowBusy={isRowBusy}
                        onRequestRoleChange={onRequestRoleChange}
                        onRequestStatusChange={onRequestStatusChange}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Mobile card layout */}
      <div className="md:hidden space-y-3">
        {users.map((item) => {
          const isSelf = item.id === currentAdminId;
          const isRowBusy = item.id === mutatingUserId;

          return (
            <Card key={item.id} variant="list" className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-accent-soft border border-accent/25 text-accent-hover type-label flex items-center justify-center shrink-0">
                    {formatInitials(item.name, item.email)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="type-label text-ink truncate">{item.name}</p>
                      {isSelf ? <Badge variant="accent">You</Badge> : null}
                    </div>
                    <p className="type-caption text-ink-secondary truncate">
                      {item.email}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/70">
                <div className="flex items-center gap-2">
                  <Badge variant={item.role === 'ADMIN' ? 'ai' : 'neutral'}>
                    {item.role}
                  </Badge>
                  <Badge variant={item.is_active ? 'success' : 'danger'} dot>
                    {item.is_active ? 'Active' : 'Deactivated'}
                  </Badge>
                </div>
                <span className="type-caption text-ink-muted tabular-nums">
                  Joined {formatCalendarDate(item.created_at)}
                </span>
              </div>

              <UserActionControls
                item={item}
                isSelf={isSelf}
                isRowBusy={isRowBusy}
                onRequestRoleChange={onRequestRoleChange}
                onRequestStatusChange={onRequestStatusChange}
                fullWidthMobile
              />
            </Card>
          );
        })}
      </div>
    </>
  );
}
