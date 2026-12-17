import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../../api/admin';
import UserManagementTable from '../../components/admin/UserManagementTable';
import { CountBadge } from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import Input, { Select } from '../../components/ui/Input';
import { SkeletonRow } from '../../components/ui/Skeleton';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';

const PAGE_SIZE = 20;

function buildDialogMeta(pendingAction) {
  if (!pendingAction) return null;
  const { type, user, nextValue } = pendingAction;

  if (type === 'role') {
    const promoting = nextValue === 'ADMIN';
    return {
      title: promoting
        ? 'Promote user to Administrator?'
        : 'Remove Administrator role?',
      description: promoting
        ? `${user.name} (${user.email}) will gain access to the Admin Console, user management, and aggregate system statistics. Private user notes and recordings remain isolated.`
        : `${user.name} (${user.email}) will become a standard USER and lose access to the Admin Console immediately.`,
      confirmLabel: promoting ? 'Promote to Admin' : 'Set as User',
      confirmVariant: promoting ? 'primary' : 'danger',
    };
  }

  const activating = Boolean(nextValue);
  return {
    title: activating ? 'Reactivate user account?' : 'Deactivate user account?',
    description: activating
      ? `${user.name} (${user.email}) will regain the ability to sign in and use VoiceNote.`
      : `${user.name} (${user.email}) will be blocked from signing in and any active sessions will be terminated with HTTP 403. Their notes and recordings are preserved.`,
    confirmLabel: activating ? 'Reactivate' : 'Deactivate',
    confirmVariant: activating ? 'primary' : 'danger',
  };
}

export default function AdminUsers() {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(0);

  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [pendingAction, setPendingAction] = useState(null);
  const [mutationError, setMutationError] = useState('');
  const [isMutating, setIsMutating] = useState(false);

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    roleFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const loadUsers = useCallback(
    async ({ signal, background = false } = {}) => {
      if (background) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const isActiveParam =
          statusFilter === 'ACTIVE'
            ? true
            : statusFilter === 'INACTIVE'
            ? false
            : undefined;

        const data = await fetchAdminUsers({
          role: roleFilter === 'ALL' ? undefined : roleFilter,
          isActive: isActiveParam,
          q: debouncedSearch,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
          signal,
        });

        if (signal?.aborted) return;
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setTotal(typeof data?.total === 'number' ? data.total : 0);
      } catch (err) {
        if (signal?.aborted || err.name === 'CanceledError') return;
        const detail = err.response?.data?.detail;
        setError(
          typeof detail === 'string' && detail.trim()
            ? detail
            : 'Unable to load users right now.'
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [debouncedSearch, roleFilter, statusFilter, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadUsers({ signal: controller.signal });
    return () => controller.abort();
  }, [loadUsers]);

  const handleSearchChange = (event) => {
    setSearchInput(event.target.value);
    setPage(0);
  };

  const handleRoleFilterChange = (event) => {
    setRoleFilter(event.target.value);
    setPage(0);
  };

  const handleStatusFilterChange = (event) => {
    setStatusFilter(event.target.value);
    setPage(0);
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setPage(0);
  };

  const handleRequestRoleChange = (targetUser, nextRole) => {
    setMutationError('');
    setPendingAction({ type: 'role', user: targetUser, nextValue: nextRole });
  };

  const handleRequestStatusChange = (targetUser, nextIsActive) => {
    setMutationError('');
    setPendingAction({ type: 'status', user: targetUser, nextValue: nextIsActive });
  };

  const handleCancelDialog = () => {
    if (isMutating) return;
    setPendingAction(null);
    setMutationError('');
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    const { type, user: targetUser, nextValue } = pendingAction;

    setIsMutating(true);
    setMutationError('');

    try {
      if (type === 'role') {
        await updateAdminUserRole(targetUser.id, nextValue);
        showToast({
          title: 'Role updated',
          message: `${targetUser.name} is now assigned the ${nextValue} role.`,
          variant: 'success',
        });
      } else {
        await updateAdminUserStatus(targetUser.id, nextValue);
        showToast({
          title: nextValue ? 'Account reactivated' : 'Account deactivated',
          message: nextValue
            ? `${targetUser.name} can now sign in again.`
            : `${targetUser.name}'s account has been deactivated.`,
          variant: 'success',
        });
      }

      setPendingAction(null);
      await loadUsers({ background: true });
    } catch (err) {
      const detail = err.response?.data?.detail;
      const message =
        typeof detail === 'string' && detail.trim()
          ? detail
          : 'Unable to update this user account.';
      setMutationError(message);
      showToast({
        title: 'Action failed',
        message,
        variant: 'danger',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startItem = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endItem = Math.min(total, (page + 1) * PAGE_SIZE);
  const dialogMeta = buildDialogMeta(pendingAction);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1.5 min-w-0">
          <p className="type-eyebrow text-ink-muted">
            System Administration
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="type-page-title text-ink">
              User Management
            </h1>
            <CountBadge>{total} total</CountBadge>
          </div>
          <p className="type-body-sm text-ink-secondary max-w-2xl">
            Manage registered VoiceNote accounts, assign USER or ADMIN roles,
            and activate or deactivate access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link to="/admin">
            <Button variant="ghost" size="md" leftIcon={ArrowLeft}>
              Overview
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="md"
            leftIcon={RefreshCw}
            loading={refreshing}
            onClick={() => loadUsers({ background: users.length > 0 })}
          >
            Refresh
          </Button>
        </div>
      </header>

      {/* Search & Filter Toolbar */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-2 lg:col-span-5">
            <Input
              label="Search users"
              type="search"
              placeholder="Search by name or email..."
              leftIcon={Search}
              value={searchInput}
              onChange={handleSearchChange}
              rightElement={
                searchInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setPage(0);
                    }}
                    aria-label="Clear search query"
                    className="p-1 rounded-md text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="lg:col-span-3">
            <Select
              label="Role"
              value={roleFilter}
              onChange={handleRoleFilterChange}
            >
              <option value="ALL">All roles</option>
              <option value="USER">Standard (USER)</option>
              <option value="ADMIN">Administrators (ADMIN)</option>
            </Select>
          </div>

          <div className="lg:col-span-3">
            <Select
              label="Account status"
              value={statusFilter}
              onChange={handleStatusFilterChange}
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active only</option>
              <option value="INACTIVE">Deactivated only</option>
            </Select>
          </div>

          <div className="sm:col-span-2 lg:col-span-1 flex lg:justify-end">
            {hasActiveFilters ? (
              <Button
                variant="ghost"
                size="md"
                onClick={handleClearFilters}
                className="w-full lg:w-auto"
              >
                Reset
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {error && users.length > 0 ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/30 bg-danger/10 px-4 py-3 text-danger-ink"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={17} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
            <span className="type-body-sm">{error}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadUsers({ background: true })}
          >
            Try again
          </Button>
        </div>
      ) : null}

      {loading ? (
        <Card className="p-0 divide-y divide-border" aria-busy="true" aria-label="Loading users">
          {[0, 1, 2, 3, 4].map((idx) => (
            <SkeletonRow key={idx} />
          ))}
        </Card>
      ) : error && users.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          firstRun={false}
          title="Could not load user directory"
          description={error}
          action={
            <Button variant="primary" size="md" onClick={() => loadUsers()}>
              Retry
            </Button>
          }
        />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          firstRun={false}
          title={hasActiveFilters ? 'No matching users found' : 'No registered users'}
          description={
            hasActiveFilters
              ? 'Try clearing or adjusting your search query, role, or status filters.'
              : 'Registered VoiceNote user accounts will appear here.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="md" onClick={handleClearFilters}>
                Clear filters
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <UserManagementTable
            users={users}
            currentAdminId={currentAdmin?.id ?? null}
            mutatingUserId={isMutating ? pendingAction?.user?.id ?? null : null}
            onRequestRoleChange={handleRequestRoleChange}
            onRequestStatusChange={handleRequestStatusChange}
          />

          {/* Pagination footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <p className="type-caption text-ink-secondary tabular-nums">
              Showing {startItem}–{endItem} of {total} user{total === 1 ? '' : 's'}
            </p>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={ChevronLeft}
                disabled={page === 0 || refreshing}
                onClick={() => setPage((prev) => Math.max(0, prev - 1))}
              >
                Previous
              </Button>

              <span className="type-label text-ink-secondary px-2 tabular-nums">
                Page {page + 1} of {totalPages}
              </span>

              <Button
                variant="secondary"
                size="sm"
                rightIcon={ChevronRight}
                disabled={page + 1 >= totalPages || refreshing}
                onClick={() => setPage((prev) => prev + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingAction)}
        onCancel={handleCancelDialog}
        onConfirm={handleConfirmAction}
        title={dialogMeta?.title || ''}
        description={dialogMeta?.description || ''}
        confirmLabel={dialogMeta?.confirmLabel || 'Confirm'}
        confirmVariant={dialogMeta?.confirmVariant || 'primary'}
        isConfirming={isMutating}
      >
        {mutationError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-danger-ink"
          >
            <AlertCircle
              size={16}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="type-caption text-danger-ink">{mutationError}</span>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
