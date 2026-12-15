import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Languages,
  RefreshCw,
  Search,
} from 'lucide-react';
import { formatTranscriptLanguageLabel } from '../../lib/audio';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import { formatTimestampMmSs } from './TranscriptSegments';

function HighlightedMatch({ text, query }) {
  if (!text) return null;
  const trimmed = typeof query === 'string' ? query.trim() : '';
  if (!trimmed) return text;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  if (parts.length <= 1) return text;

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="bg-accent-soft text-ink rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export default function TranscriptSearchResults({
  query,
  results,
  loading,
  error,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onRetry,
  onClearSearch,
}) {
  const items = results?.items || [];
  const total = results?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(total, (page - 1) * pageSize + items.length);

  if (loading) {
    return (
      <div
        aria-busy="true"
        aria-label="Searching transcripts"
        className="space-y-3"
      >
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="bg-surface border border-border rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-5 w-28" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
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
              Could not search transcripts
            </h2>
            <p className="text-sm text-ink-secondary">{error}</p>
          </div>
        </div>
        <Button
          variant="secondary"
          leftIcon={RefreshCw}
          onClick={onRetry}
        >
          Retry
        </Button>
      </div>
    );
  }

  if (total === 0 || items.length === 0) {
    return (
      <EmptyState
        icon={Search}
        title={`No transcript segments match '${query}'`}
        description="Search checks completed transcripts across your recordings in English, Hindi, and Gujarati."
        action={
          <Button variant="secondary" onClick={onClearSearch}>
            Clear search
          </Button>
        }
      />
    );
  }

  return (
    <section aria-label="Transcript search results" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
        <p>
          Showing <span className="font-mono text-ink">{startIndex}</span>–
          <span className="font-mono text-ink">{endIndex}</span> of{' '}
          <span className="font-mono text-ink">{total}</span> matching{' '}
          {total === 1 ? 'segment' : 'segments'}
        </p>

        <label className="inline-flex items-center gap-2">
          <span>Per page</span>
          <select
            aria-label="Results per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 bg-surface text-ink text-xs rounded-lg border border-border px-2 focus:border-accent"
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </label>
      </div>

      <ul className="space-y-3">
        {items.map((item) => {
          const targetUrl = `/recordings/${item.recording_id}?t=${encodeURIComponent(
            item.start_sec
          )}&segment=${encodeURIComponent(item.segment_id)}`;
          const startLabel = formatTimestampMmSs(item.start_sec);
          const endLabel = formatTimestampMmSs(item.end_sec);

          return (
            <li key={`${item.recording_id}-${item.segment_id}`}>
              <Link
                to={targetUrl}
                className="block bg-surface border border-border hover:border-accent rounded-2xl p-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] space-y-3 transition-[border-color,box-shadow] duration-150 ease-in-out group"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <h2 className="font-serif text-lg font-semibold text-ink group-hover:text-accent transition-[color] duration-150 ease-in-out break-words">
                    {item.recording_title}
                  </h2>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Badge variant="neutral">
                      <Languages
                        size={13}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{formatTranscriptLanguageLabel(item.language)}</span>
                    </Badge>
                    <Badge variant="accent">
                      <Clock
                        size={13}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="font-mono tabular-nums">
                        {startLabel} – {endLabel}
                      </span>
                    </Badge>
                  </div>
                </div>

                <p className="text-sm sm:text-base leading-[1.65] text-ink break-words">
                  <HighlightedMatch text={item.text} query={query} />
                </p>

                <div className="pt-1 flex items-center justify-end gap-1.5 text-xs font-medium text-accent group-hover:text-accent-hover">
                  <span>Open at {startLabel}</span>
                  <ArrowRight
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>

      {totalPages > 1 ? (
        <nav
          aria-label="Search results pagination"
          className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border"
        >
          <Button
            variant="secondary"
            size="sm"
            leftIcon={ChevronLeft}
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </Button>

          <span className="text-xs text-ink-secondary font-mono tabular-nums">
            Page {page} of {totalPages}
          </span>

          <Button
            variant="secondary"
            size="sm"
            rightIcon={ChevronRight}
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </section>
  );
}
