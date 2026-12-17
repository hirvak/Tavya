import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  FileText,
  ListTodo,
  RefreshCw,
  ShieldCheck,
  Tags,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { fetchAdminStats } from '../../api/admin';
import DonutChart from '../../components/charts/DonutChart';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card, { StatCard } from '../../components/ui/Card';
import EmptyState from '../../components/ui/EmptyState';
import Skeleton from '../../components/ui/Skeleton';

function formatRecordingDuration(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0m recorded';
  }
  if (totalSeconds < 60) {
    return `${Math.round(totalSeconds)}s total audio`;
  }
  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = totalSeconds / 3600;
  if (hours >= 1) {
    return `${hours.toFixed(1)}h (${totalMinutes} min) total audio`;
  }
  return `${totalMinutes} min total audio`;
}

function formatPercentage(part, total) {
  if (!total || total <= 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

function AdminDashboardSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading administrator statistics"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} variant="stat" className="space-y-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3 w-32" />
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-7 h-72 w-full rounded-[16px]" />
        <Skeleton className="lg:col-span-5 h-72 w-full rounded-[16px]" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} variant="stat" className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-12" />
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadStats = useCallback(async ({ signal, background = false } = {}) => {
    if (background) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
      const data = await fetchAdminStats({ signal });
      if (signal?.aborted) return;
      setStats(data);
    } catch (err) {
      if (signal?.aborted || err.name === 'CanceledError') return;
      const detail = err.response?.data?.detail;
      setError(
        typeof detail === 'string' && detail.trim()
          ? detail
          : 'Unable to load application statistics right now.'
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadStats({ signal: controller.signal });
    return () => controller.abort();
  }, [loadStats]);

  const statusBreakdown = useMemo(() => {
    const byStatus = stats?.transcriptions_by_status || {};
    return [
      {
        key: 'completed',
        label: 'Completed',
        value: Number(byStatus.completed) || 0,
        colorVar: 'var(--color-success)',
        badgeVariant: 'success',
      },
      {
        key: 'processing',
        label: 'Processing',
        value: Number(byStatus.processing) || 0,
        colorVar: 'var(--color-accent)',
        badgeVariant: 'accent',
      },
      {
        key: 'pending',
        label: 'Pending',
        value: Number(byStatus.pending) || 0,
        colorVar: 'var(--color-warning)',
        badgeVariant: 'warning',
      },
      {
        key: 'failed',
        label: 'Failed',
        value: Number(byStatus.failed) || 0,
        colorVar: 'var(--color-danger)',
        badgeVariant: 'danger',
      },
    ];
  }, [stats]);

  const activeUsersPct = useMemo(() => {
    if (!stats || stats.total_users <= 0) return 0;
    return Math.round((stats.active_users / stats.total_users) * 100);
  }, [stats]);

  const inactiveUsersPct = useMemo(() => {
    if (!stats || stats.total_users <= 0) return 0;
    return Math.max(0, 100 - activeUsersPct);
  }, [stats, activeUsersPct]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1.5 min-w-0">
          <p className="type-eyebrow text-ink-muted">
            System Administration
          </p>
          <h1 className="type-page-title text-ink">
            Admin Overview
          </h1>
          <p className="type-body-sm text-ink-secondary max-w-2xl">
            Aggregate account and platform metrics across VoiceNote. Private user
            notes, recordings, and transcripts remain strictly isolated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="md"
            leftIcon={RefreshCw}
            loading={refreshing}
            onClick={() => loadStats({ background: Boolean(stats) })}
          >
            Refresh
          </Button>

          <Link to="/admin/users">
            <Button variant="primary" size="md" rightIcon={ArrowRight}>
              User Management
            </Button>
          </Link>
        </div>
      </header>

      {error && stats ? (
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
            onClick={() => loadStats({ background: true })}
          >
            Try again
          </Button>
        </div>
      ) : null}

      {loading ? (
        <AdminDashboardSkeleton />
      ) : error && !stats ? (
        <EmptyState
          icon={AlertCircle}
          firstRun={false}
          title="Could not load admin statistics"
          description={error}
          action={
            <Button variant="primary" size="md" onClick={() => loadStats()}>
              Retry
            </Button>
          }
        />
      ) : !stats ? (
        <EmptyState
          icon={ShieldCheck}
          firstRun={false}
          title="No statistics available"
          description="Application statistics returned an empty response."
        />
      ) : (
        <>
          {/* Primary metric cards */}
          <section aria-label="Primary application metrics">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Users"
                value={stats.total_users}
                helper={`${stats.active_users} active · ${stats.inactive_users} inactive`}
                icon={Users}
                accentTone="accent"
              />
              <StatCard
                label="Administrators"
                value={stats.admin_users}
                helper={`${stats.standard_users} standard users`}
                icon={ShieldCheck}
                accentTone="ai"
              />
              <StatCard
                label="Total Recordings"
                value={stats.total_recordings}
                helper={formatRecordingDuration(stats.total_recording_duration_seconds)}
                icon={AudioLines}
                accentTone="record"
              />
              <StatCard
                label="Total Notes"
                value={stats.total_notes}
                helper={`${stats.total_action_items} action items · ${stats.total_tags} tags`}
                icon={FileText}
                accentTone="success"
              />
            </div>
          </section>

          {/* Breakdown & analytics */}
          <section
            aria-label="Account and transcription breakdowns"
            className="grid grid-cols-1 lg:grid-cols-12 gap-5"
          >
            <Card className="lg:col-span-7 flex flex-col justify-between gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="type-section-title text-ink">
                    Transcriptions by Status
                  </h2>
                  <p className="type-caption text-ink-secondary">
                    Real-time breakdown across {stats.total_transcriptions} transcription
                    {stats.total_transcriptions === 1 ? '' : 's'}
                  </p>
                </div>
                <Badge variant="neutral">
                  <span className="tabular-nums">{stats.total_transcriptions} total</span>
                </Badge>
              </div>

              <DonutChart
                data={statusBreakdown.map((item) => ({
                  label: item.label,
                  value: item.value,
                  colorVar: item.colorVar,
                }))}
                centerLabel="Jobs"
                unit="jobs"
                title="Transcriptions by status"
                emptyText="No transcriptions have been queued yet."
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-border">
                {statusBreakdown.map((item) => (
                  <div
                    key={item.key}
                    className="rounded-xl bg-sunken/70 border border-border px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <Badge variant={item.badgeVariant} dot>
                      {item.label}
                    </Badge>
                    <span className="type-label text-ink tabular-nums">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-5 flex flex-col justify-between gap-5">
              <div className="space-y-1">
                <h2 className="type-section-title text-ink">
                  Account Health & Roles
                </h2>
                <p className="type-caption text-ink-secondary">
                  Active versus deactivated accounts and role distribution
                </p>
              </div>

              {stats.total_users === 0 ? (
                <p className="type-body-sm text-ink-muted py-4">
                  No registered user accounts found.
                </p>
              ) : (
                <div className="space-y-4">
                  {/* Active vs Inactive bar */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-label text-ink-secondary">
                        Account Status
                      </span>
                      <span className="type-caption tabular-nums text-ink-muted">
                        {activeUsersPct}% active
                      </span>
                    </div>
                    <div
                      className="h-3 w-full rounded-full bg-sunken border border-border overflow-hidden flex"
                      role="img"
                      aria-label={`${stats.active_users} active users and ${stats.inactive_users} inactive users`}
                    >
                      <div
                        className="h-full bg-success transition-[width] duration-300"
                        style={{ width: `${activeUsersPct}%` }}
                      />
                      {inactiveUsersPct > 0 ? (
                        <div
                          className="h-full bg-danger/70 transition-[width] duration-300"
                          style={{ width: `${inactiveUsersPct}%` }}
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-elevated p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-success-ink">
                        <UserCheck size={15} strokeWidth={1.85} aria-hidden="true" />
                        <span className="type-label">Active</span>
                      </div>
                      <p className="type-stat text-ink">{stats.active_users}</p>
                      <p className="type-caption tabular-nums">
                        {formatPercentage(stats.active_users, stats.total_users)} of users
                      </p>
                    </div>

                    <div className="rounded-xl border border-border bg-elevated p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-danger-ink">
                        <UserX size={15} strokeWidth={1.85} aria-hidden="true" />
                        <span className="type-label">Inactive</span>
                      </div>
                      <p className="type-stat text-ink">{stats.inactive_users}</p>
                      <p className="type-caption tabular-nums">
                        {formatPercentage(stats.inactive_users, stats.total_users)} of users
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-sunken/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Badge variant="ai">ADMIN: {stats.admin_users}</Badge>
                      <Badge variant="neutral">USER: {stats.standard_users}</Badge>
                    </div>
                    <span className="type-caption tabular-nums">
                      {formatPercentage(stats.admin_users, stats.total_users)} admin
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
                <span className="type-caption text-ink-secondary">
                  Assign roles or suspend accounts
                </span>
                <Link to="/admin/users">
                  <Button variant="secondary" size="sm" rightIcon={ArrowRight}>
                    Manage users
                  </Button>
                </Link>
              </div>
            </Card>
          </section>

          {/* Additional aggregate platform metrics */}
          <section aria-label="Additional platform totals">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <StatCard
                label="Transcriptions"
                value={stats.total_transcriptions}
                helper="All pipeline jobs"
                icon={AudioLines}
                accentTone="neutral"
              />
              <StatCard
                label="Action Items"
                value={stats.total_action_items}
                helper="Extracted & saved"
                icon={ListTodo}
                accentTone="neutral"
              />
              <StatCard
                label="Tags"
                value={stats.total_tags}
                helper="User-created tags"
                icon={Tags}
                accentTone="neutral"
              />
              <StatCard
                label="Audio Duration"
                value={
                  stats.total_recording_duration_seconds >= 3600
                    ? `${(stats.total_recording_duration_seconds / 3600).toFixed(1)}h`
                    : `${Math.round(stats.total_recording_duration_seconds / 60)}m`
                }
                helper={`${Math.round(stats.total_recording_duration_seconds)}s total`}
                icon={AudioLines}
                accentTone="neutral"
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
