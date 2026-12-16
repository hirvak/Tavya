import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Clock,
  ListTodo,
  Mic,
  RefreshCw,
} from 'lucide-react';
import {
  fetchActionItems,
  updateActionItemStatus,
} from '../api/actionItems';
import { fetchNotes } from '../api/notes';
import { fetchRecordings } from '../api/recordings';
import ActionItemsWidget from '../components/dashboard/ActionItemsWidget';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import FavouriteNotes from '../components/dashboard/FavouriteNotes';
import RecentNotes from '../components/dashboard/RecentNotes';
import RecentRecordings from '../components/dashboard/RecentRecordings';
import Button from '../components/ui/Button';
import Card, { StatCard } from '../components/ui/Card';
import Skeleton, { SkeletonCard } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import {
  formatDurationMs,
  formatTranscriptLanguageLabel,
} from '../lib/audio';
import { formatNoteDate } from '../lib/formatDate';

function sortByNewestFirst(items) {
  return [...items].sort((a, b) => {
    const timeA = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b?.created_at ? new Date(b.created_at).getTime() : 0;
    const safeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeB = Number.isNaN(timeB) ? 0 : timeB;
    return safeB - safeA;
  });
}

function formatTotalHoursMetric(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return { primary: '0m', helper: 'Ready to record' };
  }
  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = totalSeconds / 3600;
  if (hours >= 1) {
    return {
      primary: `${hours.toFixed(1)}h`,
      helper: `${totalMinutes} min total audio`,
    };
  }
  return {
    primary: `${Math.max(1, totalMinutes)}m`,
    helper: `${Math.round(totalSeconds)} sec total audio`,
  };
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} variant="stat" className="space-y-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-16" />
            <Skeleton className="h-3 w-28" />
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-6 h-56 w-full rounded-[20px]" />
        <Skeleton className="lg:col-span-6 h-56 w-full rounded-[16px]" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-6 h-56 w-full rounded-[16px]" />
        <Skeleton className="lg:col-span-6 h-56 w-full rounded-[16px]" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [notes, setNotes] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [actionItems, setActionItems] = useState([]);
  const [actionItemsAvailable, setActionItemsAvailable] = useState(true);
  const [updatingActionIds, setUpdatingActionIds] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const [notesResult, recordingsResult, actionItemsResult] =
        await Promise.allSettled([
          fetchNotes({ signal }),
          fetchRecordings({ signal }),
          fetchActionItems({ signal }),
        ]);

      if (signal?.aborted) return;

      const rejectedWith401 = [
        notesResult,
        recordingsResult,
        actionItemsResult,
      ].some(
        (res) => res.status === 'rejected' && res.reason?.response?.status === 401
      );
      if (rejectedWith401) {
        return;
      }

      if (
        notesResult.status === 'rejected' &&
        recordingsResult.status === 'rejected'
      ) {
        const err = notesResult.reason;
        if (!err?.response) {
          setError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setError(
            typeof detail === 'string'
              ? detail
              : 'Unable to load workspace data right now.'
          );
        }
        return;
      }

      setNotes(
        notesResult.status === 'fulfilled' && Array.isArray(notesResult.value)
          ? notesResult.value
          : []
      );
      setRecordings(
        recordingsResult.status === 'fulfilled' &&
          Array.isArray(recordingsResult.value)
          ? recordingsResult.value
          : []
      );

      if (actionItemsResult.status === 'fulfilled') {
        setActionItems(
          Array.isArray(actionItemsResult.value) ? actionItemsResult.value : []
        );
        setActionItemsAvailable(true);
      } else {
        setActionItems([]);
        setActionItemsAvailable(false);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const handleToggleActionItemStatus = async (item) => {
    if (!item || updatingActionIds[item.id]) return;
    const nextStatus = item.status === 'completed' ? 'pending' : 'completed';

    setUpdatingActionIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const updated = await updateActionItemStatus(item.id, nextStatus);
      setActionItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, ...updated } : row))
      );
      showToast({
        title:
          nextStatus === 'completed'
            ? 'Action item completed'
            : 'Action item reopened',
        message: item.task,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Could not update action item',
        message: 'Please try again.',
        variant: 'error',
      });
    } finally {
      setUpdatingActionIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const sortedNotes = useMemo(() => sortByNewestFirst(notes), [notes]);
  const sortedRecordings = useMemo(
    () => sortByNewestFirst(recordings),
    [recordings]
  );

  const analytics = useMemo(() => {
    const totalRecordings = sortedRecordings.length;
    const totalSeconds = sortedRecordings.reduce(
      (sum, rec) =>
        sum +
        (typeof rec?.duration === 'number' && Number.isFinite(rec.duration)
          ? Math.max(0, rec.duration)
          : 0),
      0
    );
    const hoursMetric = formatTotalHoursMetric(totalSeconds);

    const completedRecordings = sortedRecordings.filter(
      (rec) => rec?.transcription_status === 'completed'
    );
    const activeJobsCount = sortedRecordings.filter(
      (rec) =>
        rec?.transcription_status === 'pending' ||
        rec?.transcription_status === 'processing'
    ).length;

    const latestTranscript =
      completedRecordings.find(
        (rec) =>
          typeof rec?.transcript_preview === 'string' &&
          rec.transcript_preview.trim().length > 0
      ) ||
      completedRecordings[0] ||
      null;

    const openActionItemsCount = actionItems.filter(
      (item) => item?.status !== 'completed'
    ).length;
    const completedActionItemsCount = actionItems.filter(
      (item) => item?.status === 'completed'
    ).length;

    return {
      totalRecordings,
      hoursPrimary: hoursMetric.primary,
      hoursHelper: hoursMetric.helper,
      transcriptsReady: completedRecordings.length,
      transcriptsHelper:
        activeJobsCount > 0
          ? `${activeJobsCount} in progress`
          : totalRecordings > 0
          ? `Of ${totalRecordings} recordings`
          : 'No transcriptions yet',
      openActionItemsCount,
      completedActionItemsCount,
      latestTranscript,
    };
  }, [sortedRecordings, actionItems]);

  return (
    <div className="space-y-7">
      <DashboardHeader
        userName={user?.name}
        onCreateNote={() => navigate('/notes/new')}
        onRecordAudio={() => navigate('/record')}
        onUploadAudio={() => navigate('/library')}
      />

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <Card
          variant="standard"
          role="alert"
          className="border-danger/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger-ink shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="type-card-title text-ink">
                Could not load dashboard
              </h2>
              <p className="type-body-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            onClick={() => loadDashboard()}
          >
            Retry
          </Button>
        </Card>
      ) : (
        <>
          {/* Row 2: Four Clean Compact Statistic Cards */}
          <section
            aria-label="Workspace statistics"
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <StatCard
              label="Total recordings"
              value={analytics.totalRecordings}
              helper={
                sortedNotes.length > 0
                  ? `${sortedNotes.length} notes in library`
                  : 'Audio library count'
              }
              icon={AudioLines}
              accentTone="accent"
            />

            <StatCard
              label="Hours recorded"
              value={analytics.hoursPrimary}
              helper={analytics.hoursHelper}
              icon={Clock}
              accentTone="accent"
            />

            <StatCard
              label="Transcripts ready"
              value={analytics.transcriptsReady}
              helper={analytics.transcriptsHelper}
              icon={CheckCircle2}
              accentTone="success"
            />

            <StatCard
              label="Open action items"
              value={
                actionItemsAvailable ? analytics.openActionItemsCount : '—'
              }
              helper={
                actionItemsAvailable
                  ? `${analytics.completedActionItemsCount} completed`
                  : 'Unavailable right now'
              }
              icon={ListTodo}
              accentTone="neutral"
            />
          </section>

          {/* Row 3: Latest Transcript Feature Card + Action Items */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <Card
              variant="feature"
              className="lg:col-span-6 h-full flex flex-col justify-between gap-4"
            >
              {analytics.latestTranscript ? (
                <>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-studio-pill border border-studio-pill-border type-eyebrow text-studio-pill-ink">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-mint"
                          aria-hidden="true"
                        />
                        Latest transcript
                      </span>
                      <span className="type-mono text-studio-muted">
                        {formatDurationMs(
                          Math.round(
                            (analytics.latestTranscript.duration || 0) * 1000
                          )
                        )}
                      </span>
                    </div>

                    <h2 className="type-section-title text-studio-ink line-clamp-2">
                      {analytics.latestTranscript.title?.trim() ||
                        'Untitled recording'}
                    </h2>

                    <p className="type-body-sm text-studio-muted line-clamp-3">
                      {analytics.latestTranscript.transcript_preview?.trim() ||
                        'Completed transcription is ready to inspect, edit, or summarize.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-studio-border">
                    <span className="type-caption text-studio-muted tabular-nums">
                      {analytics.latestTranscript.transcription_language
                        ? formatTranscriptLanguageLabel(
                            analytics.latestTranscript.transcription_language
                          )
                        : 'Auto-detected'}{' '}
                      · {formatNoteDate(analytics.latestTranscript.created_at)}
                    </span>

                    <Link
                      to={`/recordings/${analytics.latestTranscript.id}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[10px] bg-accent hover:bg-accent-hover text-on-accent type-button transition-[background-color] duration-150 shrink-0"
                    >
                      <span>Open transcript</span>
                      <ArrowRight size={14} strokeWidth={1.85} aria-hidden="true" />
                    </Link>
                  </div>
                </>
              ) : (
                <div className="my-auto space-y-4">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-studio-pill border border-studio-pill-border type-eyebrow text-studio-pill-ink">
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-mint"
                      aria-hidden="true"
                    />
                    Latest transcript
                  </span>
                  <div className="space-y-1.5">
                    <h2 className="type-section-title text-studio-ink">
                      No completed transcripts yet
                    </h2>
                    <p className="type-body-sm text-studio-muted">
                      Record or upload audio and run transcription to surface
                      your latest spoken notes here.
                    </p>
                  </div>
                  <Button
                    variant="record"
                    size="sm"
                    leftIcon={Mic}
                    onClick={() => navigate('/record')}
                  >
                    Open Audio Recorder
                  </Button>
                </div>
              )}
            </Card>

            <div className="lg:col-span-6">
              <ActionItemsWidget
                actionItems={actionItems}
                available={actionItemsAvailable}
                updatingIds={updatingActionIds}
                onToggleStatus={handleToggleActionItemStatus}
              />
            </div>
          </div>

          {/* Row 4: Recent Recordings + Recent Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-6">
              <RecentRecordings
                recordings={sortedRecordings}
                onRecordAudio={() => navigate('/record')}
              />
            </div>

            <div className="lg:col-span-6">
              <RecentNotes
                notes={sortedNotes}
                onCreateNote={() => navigate('/notes/new')}
                onRecordAudio={() => navigate('/record')}
              />
            </div>
          </div>

          {/* Row 5: Favourites */}
          <FavouriteNotes notes={sortedNotes} />
        </>
      )}
    </div>
  );
}
