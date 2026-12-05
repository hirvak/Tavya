import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarDays, FileText, RefreshCw, Star } from 'lucide-react';
import { fetchNotes } from '../api/notes';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import FavouriteNotes from '../components/dashboard/FavouriteNotes';
import QuickActions from '../components/dashboard/QuickActions';
import RecentNotes from '../components/dashboard/RecentNotes';
import StatsCard from '../components/dashboard/StatsCard';
import Button from '../components/ui/Button';
import Skeleton, { SkeletonCard } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { isCreatedToday } from '../lib/formatDate';

function sortNotesNewestFirst(items) {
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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="bg-surface border border-border rounded-xl p-5 space-y-3"
          >
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-14" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[0, 1, 2].map((idx) => (
          <Skeleton key={idx} className="h-[74px] w-full rounded-xl" />
        ))}
      </div>

      <div className="space-y-3">
        <Skeleton className="h-6 w-32" />
        <div className="bg-surface border border-border rounded-xl divide-y divide-border">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3.5 w-3/4" />
              </div>
              <Skeleton className="h-3.5 w-16" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <Skeleton className="h-6 w-28" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboardNotes = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchNotes({ signal });
      if (!signal?.aborted) {
        setNotes(data);
      }
    } catch (err) {
      if (signal?.aborted) return;
      if (err.response?.status === 401) {
        // Handled globally by AuthContext + Axios interceptor
        return;
      }
      if (!err.response) {
        setError("Can't reach the server, try again.");
      } else {
        const detail = err.response.data?.detail;
        setError(
          typeof detail === 'string'
            ? detail
            : 'Unable to load your notes right now.'
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboardNotes(controller.signal);
    return () => controller.abort();
  }, [loadDashboardNotes]);

  const handleCreateNote = () => {
    navigate('/notes/new');
  };

  const sortedNotes = useMemo(() => sortNotesNewestFirst(notes), [notes]);

  const stats = useMemo(() => {
    const total = sortedNotes.length;
    const favourites = sortedNotes.filter((note) => Boolean(note?.is_favourite)).length;
    const createdToday = sortedNotes.filter((note) =>
      isCreatedToday(note?.created_at)
    ).length;

    return { total, favourites, createdToday };
  }, [sortedNotes]);

  return (
    <div className="space-y-8">
      <DashboardHeader
        userName={user?.name}
        onCreateNote={handleCreateNote}
      />

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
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
            onClick={() => loadDashboardNotes()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <section aria-label="Notes summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatsCard
              label="Total Notes"
              value={stats.total}
              icon={FileText}
            />
            <StatsCard
              label="Favourite Notes"
              value={stats.favourites}
              icon={Star}
            />
            <StatsCard
              label="Notes Created Today"
              value={stats.createdToday}
              icon={CalendarDays}
            />
          </section>

          <QuickActions onCreateNote={handleCreateNote} />

          <RecentNotes
            notes={sortedNotes}
            onCreateNote={handleCreateNote}
          />

          <FavouriteNotes notes={sortedNotes} />
        </>
      )}
    </div>
  );
}
