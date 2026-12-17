import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { fetchAdminAuditLogs } from '../../api/admin';
import AuditLogTable from '../../components/admin/AuditLogTable';
import { CountBadge } from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import EmptyState from '../../components/ui/EmptyState';
import Input, { Select } from '../../components/ui/Input';
import { SkeletonRow } from '../../components/ui/Skeleton';
import { useDebounce } from '../../hooks/useDebounce';

const PAGE_SIZE = 20;

function toLocalDayIso(dateStr, { endOfDay = false } = {}) {
  if (!dateStr || typeof dateStr !== 'string') return undefined;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) {
    return undefined;
  }
  const [year, month, day] = parts;
  const localDate = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  if (Number.isNaN(localDate.getTime())) return undefined;
  return localDate.toISOString();
}

export default function AdminAuditLogs() {
  const [actionFilter, setActionFilter] = useState('ALL');
  const [actorQuery, setActorQuery] = useState('');
  const [targetQuery, setTargetQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(0);

  const debouncedActorQ = useDebounce(actorQuery, 300);
  const debouncedTargetQ = useDebounce(targetQuery, 300);

  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const hasInvalidDateRange =
    Boolean(dateFrom) && Boolean(dateTo) && dateFrom > dateTo;

  const hasActiveFilters =
    actionFilter !== 'ALL' ||
    Boolean(actorQuery.trim()) ||
    Boolean(targetQuery.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const loadLogs = useCallback(
    async ({ signal, background = false } = {}) => {
      if (hasInvalidDateRange) {
        setLogs([]);
        setTotal(0);
        setLoading(false);
        setRefreshing(false);
        setError('Start date cannot be after end date.');
        return;
      }

      if (background) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const data = await fetchAdminAuditLogs({
          action: actionFilter === 'ALL' ? undefined : actionFilter,
          actorQ: debouncedActorQ,
          targetQ: debouncedTargetQ,
          dateFrom: toLocalDayIso(dateFrom, { endOfDay: false }),
          dateTo: toLocalDayIso(dateTo, { endOfDay: true }),
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
          signal,
        });

        if (signal?.aborted) return;
        setLogs(Array.isArray(data?.logs) ? data.logs : []);
        setTotal(typeof data?.total === 'number' ? data.total : 0);
      } catch (err) {
        if (signal?.aborted || err.name === 'CanceledError') return;
        const detail = err.response?.data?.detail;
        setError(
          typeof detail === 'string' && detail.trim()
            ? detail
            : 'Unable to load admin audit logs right now.'
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      actionFilter,
      debouncedActorQ,
      debouncedTargetQ,
      dateFrom,
      dateTo,
      page,
      hasInvalidDateRange,
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadLogs({ signal: controller.signal });
    return () => controller.abort();
  }, [loadLogs]);

  const handleClearFilters = () => {
    setActionFilter('ALL');
    setActorQuery('');
    setTargetQuery('');
    setDateFrom('');
    setDateTo('');
    setPage(0);
  };

  const handleResetDates = () => {
    setDateFrom('');
    setDateTo('');
    setError('');
    setPage(0);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startItem = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endItem = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1.5 min-w-0">
          <p className="type-eyebrow text-ink-muted">
            System Administration
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="type-page-title text-ink">
              Audit Logs
            </h1>
            <CountBadge>{total} events</CountBadge>
          </div>
          <p className="type-body-sm text-ink-secondary max-w-2xl">
            Immutable activity history of administrative role assignments and
            account status changes, ordered newest first.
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
            onClick={() => loadLogs({ background: logs.length > 0 })}
          >
            Refresh
          </Button>
        </div>
      </header>

      {/* Filter Toolbar */}
      <Card className="p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <Select
              label="Action"
              value={actionFilter}
              onChange={(event) => {
                setActionFilter(event.target.value);
                setPage(0);
              }}
            >
              <option value="ALL">All actions</option>
              <option value="USER_PROMOTED_TO_ADMIN">Promoted to Admin</option>
              <option value="USER_DEMOTED_TO_USER">Changed to User</option>
              <option value="ACCOUNT_DEACTIVATED">Account Deactivated</option>
              <option value="ACCOUNT_REACTIVATED">Account Reactivated</option>
            </Select>
          </div>

          <div className="lg:col-span-3">
            <Input
              label="Admin actor"
              type="search"
              placeholder="Name or email..."
              leftIcon={Search}
              value={actorQuery}
              onChange={(event) => {
                setActorQuery(event.target.value);
                setPage(0);
              }}
              rightElement={
                actorQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActorQuery('');
                      setPage(0);
                    }}
                    aria-label="Clear actor filter"
                    className="p-1 rounded-md text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="lg:col-span-2">
            <Input
              label="Target user"
              type="search"
              placeholder="Name or email..."
              leftIcon={Search}
              value={targetQuery}
              onChange={(event) => {
                setTargetQuery(event.target.value);
                setPage(0);
              }}
              rightElement={
                targetQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetQuery('');
                      setPage(0);
                    }}
                    aria-label="Clear target filter"
                    className="p-1 rounded-md text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null
              }
            />
          </div>

          <div className="lg:col-span-2">
            <Input
              label="From date"
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(0);
              }}
            />
          </div>

          <div className="lg:col-span-2">
            <Input
              label="To date"
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(0);
              }}
            />
          </div>
        </div>

        {hasActiveFilters ? (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={handleClearFilters}>
              Reset filters
            </Button>
          </div>
        ) : null}
      </Card>

      {error && !hasInvalidDateRange && logs.length > 0 ? (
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
            onClick={() => loadLogs({ background: true })}
          >
            Try again
          </Button>
        </div>
      ) : null}

      {loading ? (
        <Card
          className="p-0 divide-y divide-border"
          aria-busy="true"
          aria-label="Loading audit logs"
        >
          {[0, 1, 2, 3, 4].map((idx) => (
            <SkeletonRow key={idx} />
          ))}
        </Card>
      ) : hasInvalidDateRange ? (
        <EmptyState
          icon={AlertCircle}
          firstRun={false}
          title="Invalid date range"
          description="Start date cannot be after end date. Reset your dates to view matching audit events."
          action={
            <Button variant="secondary" size="md" onClick={handleResetDates}>
              Reset dates
            </Button>
          }
        />
      ) : error && logs.length === 0 ? (
        <EmptyState
          icon={AlertCircle}
          firstRun={false}
          title="Could not load audit logs"
          description={error}
          action={
            <Button variant="primary" size="md" onClick={() => loadLogs()}>
              Retry
            </Button>
          }
        />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          firstRun={false}
          title={hasActiveFilters ? 'No matching audit events' : 'No audit activity yet'}
          description={
            hasActiveFilters
              ? 'Try clearing or adjusting your action, actor, target, or date filters.'
              : 'Role changes and account activation/deactivation events will appear here automatically.'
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
          <AuditLogTable logs={logs} />

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <p className="type-caption text-ink-secondary tabular-nums">
              Showing {startItem}–{endItem} of {total} event{total === 1 ? '' : 's'}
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
    </div>
  );
}
