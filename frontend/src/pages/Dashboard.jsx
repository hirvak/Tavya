import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AudioLines,
  CalendarDays,
  FileText,
  RefreshCw,
  Star,
} from 'lucide-react';
import { fetchNotes } from '../api/notes';
import { fetchRecordings } from '../api/recordings';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import FavouriteNotes from '../components/dashboard/FavouriteNotes';
import QuickActions from '../components/dashboard/QuickActions';
import RecentNotes from '../components/dashboard/RecentNotes';
import RecentRecordings from '../components/dashboard/RecentRecordings';
import StatsCard from '../components/dashboard/StatsCard';
import Button from '../components/ui/Button';
import Skeleton, { SkeletonCard } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { formatDurationMs } from '../lib/audio';
import { isCreatedToday } from '../lib/formatDate';

function sortByNewestFirst(items) {
  return [...items].sort((a, b) => {
    const timeA = a?.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b?.created_at ? new Date(b.created_at).getTime() : 0;
    const safeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeB = Number.isNaN(timeB) ? 0 : timeB;
    return safeB - safeA;
  });
}

function DashboardSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-surface border border-border rounded-2xl p-5 space-y-3"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-14" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((idx) => (
          <Skeleton key={idx} className="h-[74px] w-full rounded-2xl" />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <Skeleton className="h-6 w-32" />
          <div className="bg-surface border border-border rounded-2xl divide-y divide-border">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="px-5 py-4 flex items-center justify-between gap-4"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3.5 w-3/4" />
                </div>
                <Skeleton className="h-3.5 w-16" />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <Skeleton className="h-6 w-40" />
          <div className="bg-surface border border-border rounded-2xl divide-y divide-border">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <Skeleton className="h-6 w-28" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [notes, setNotes] = useState([]);
  const [recordings, setRecordings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const [notesResult, recordingsResult] = await Promise.allSettled([
        fetchNotes({ signal }),
        fetchRecordings({ signal }),
      ]);

      if (signal?.aborted) return;

      if (notesResult.status === 'rejected') {
        const err = notesResult.reason;
        if (err?.response?.status === 401) {
          // Handled globally by AuthContext + Axios interceptor
          return;
        }
        if (!err?.response) {
          setError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setError(
            typeof detail === 'string'
              ? detail
              : 'Unable to load your notes right now.'
          );
        }
        return;
      }

      setNotes(notesResult.value);

      if (recordingsResult.status === 'fulfilled') {
        setRecordings(recordingsResult.value);
      } else {
        setRecordings([]);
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

  const handleCreateNote = () => {
    navigate('/notes/new');
  };

  const handleRecordAudio = () => {
    navigate('/record');
  };

  const sortedNotes = useMemo(() => sortByNewestFirst(notes), [notes]);
  const sortedRecordings = useMemo(
    () => sortByNewestFirst(recordings),
    [recordings]
  );

  const stats = useMemo(() => {
    const total = sortedNotes.length;
    const favourites = sortedNotes.filter((note) => Boolean(note?.is_favourite)).length;
    const createdToday = sortedNotes.filter((note) =>
      isCreatedToday(note?.created_at)
    ).length;
    const totalRecordingSeconds = sortedRecordings.reduce(
      (sum, rec) => sum + (Number.isFinite(rec?.duration) ? rec.duration : 0),
      0
    );

    return {
      total,
      favourites,
      createdToday,
      recordingsCount: sortedRecordings.length,
      recordingsDurationLabel:
        sortedRecordings.length > 0
          ? `${formatDurationMs(Math.round(totalRecordingSeconds * 1000))} total audio`
          : 'Ready to record',
    };
  }, [sortedNotes, sortedRecordings]);

  return (
    <div className="space-y-8">
      <DashboardHeader
        userName={user?.name}
        onCreateNote={handleCreateNote}
        onRecordAudio={handleRecordAudio}
      />

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-2xl p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">
                Could not load dashboard
              </h2>
              <p className="text-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            onClick={() => loadDashboard()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <section
            aria-label="Workspace summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
          >
            <StatsCard
              label="Total Notes"
              value={stats.total}
              icon={FileText}
              tone="accent"
            />
            <StatsCard
              label="Favourite Notes"
              value={stats.favourites}
              icon={Star}
              tone="warning"
            />
            <StatsCard
              label="Notes Created Today"
              value={stats.createdToday}
              icon={CalendarDays}
              tone="neutral"
            />
            <StatsCard
              label="Audio Recordings"
              value={stats.recordingsCount}
              helper={stats.recordingsDurationLabel}
              icon={AudioLines}
              tone="sage"
            />
          </section>

          <QuickActions />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <RecentNotes
                notes={sortedNotes}
                onCreateNote={handleCreateNote}
                onRecordAudio={handleRecordAudio}
              />
            </div>

            <div className="lg:col-span-5">
              <RecentRecordings
                recordings={sortedRecordings}
                onRecordAudio={handleRecordAudio}
              />
            </div>
          </div>

          <FavouriteNotes notes={sortedNotes} />
        </>
      )}
    </div>
  );
}
