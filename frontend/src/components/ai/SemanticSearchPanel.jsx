import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  Clock,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { fetchAiSettings, isAiLockedError } from '../../api/aiConfig';
import { extractAiApiError, isAiRequestCanceled } from '../../api/aiWorkspace';
import {
  DEFAULT_SEMANTIC_LIMIT,
  MAX_SEMANTIC_QUERY_LENGTH,
  semanticSearch,
} from '../../api/search';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import { formatTimestampMmSs } from '../transcription/TranscriptSegments';

const RESULT_LIMIT_OPTIONS = [10, 20, 30, 50];
const SOURCE_FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'transcript', label: 'Recordings' },
  { value: 'note', label: 'Notes' },
];
const SIMILARITY_FILTER_OPTIONS = [
  { value: 0, label: 'Any similarity' },
  { value: 0.5, label: '50%+ match' },
  { value: 0.7, label: '70%+ match' },
];
const STARTER_QUERIES = [
  'key decisions and next steps',
  'project deadlines and owners',
  'summary of main concepts',
];

function extractNoteTitleFromChunk(content) {
  if (typeof content !== 'string') return '';
  const match = content.match(/^Title:\s*(.+?)(?:\r?\n|$)/);
  return match ? match[1].trim() : '';
}

function getCleanChunkExcerpt(item) {
  const raw = typeof item?.content === 'string' ? item.content.trim() : '';
  if (!raw) return '';
  if (item?.source_type === 'note') {
    const stripped = raw.replace(/^Title:\s*.+?(?:\r?\n){1,2}/, '').trim();
    return stripped || raw;
  }
  return raw;
}

function HighlightedQueryTerms({ text, query }) {
  if (!text) return null;
  const terms = String(query || '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}-]/gu, ''))
    .filter((t) => t.length >= 3)
    .slice(0, 6);

  if (terms.length === 0) return text;
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(pattern);
  if (parts.length <= 1) return text;

  const lowerTerms = new Set(terms.map((t) => t.toLowerCase()));
  return parts.map((part, idx) =>
    lowerTerms.has(part.toLowerCase()) ? (
      <mark
        key={idx}
        className="bg-highlight-soft text-ink rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function SemanticSearchPanel({
  notesById = new Map(),
  recordingsById = new Map(),
  onAiLocked,
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(DEFAULT_SEMANTIC_LIMIT);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [minSimilarity, setMinSimilarity] = useState(0);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const [results, setResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');

  const abortRef = useRef(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const executeSearch = async (rawQuery = query, chosenLimit = limit) => {
    const cleaned = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (!cleaned) {
      setValidationError('Enter a topic, phrase, or concept to search.');
      return;
    }
    if (cleaned.length > MAX_SEMANTIC_QUERY_LENGTH) {
      setValidationError(
        `Search query cannot exceed ${MAX_SEMANTIC_QUERY_LENGTH} characters.`
      );
      return;
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const currentId = requestIdRef.current + 1;
    requestIdRef.current = currentId;

    setValidationError('');
    setApiError('');
    setIsSearching(true);

    try {
      const data = await semanticSearch({
        q: cleaned,
        limit: chosenLimit,
        signal: controller.signal,
      });

      if (controller.signal.aborted || requestIdRef.current !== currentId) {
        return;
      }

      setResults({
        query: data?.query || cleaned,
        items: Array.isArray(data?.items) ? data.items : [],
        total: typeof data?.total === 'number' ? data.total : 0,
      });
      setFocusedIndex(-1);
    } catch (err) {
      if (isAiRequestCanceled(err) || controller.signal.aborted) return;
      if (requestIdRef.current !== currentId) return;
      if (err?.response?.status === 401) return;
      if (isAiLockedError(err)) {
        onAiLocked?.(err?.response?.data?.detail);
      }

      setApiError(
        extractAiApiError(
          err,
          'Semantic search is temporarily unavailable. Please try again.'
        )
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (requestIdRef.current === currentId) {
        setIsSearching(false);
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    executeSearch(query, limit);
  };

  const handleCancel = () => {
    requestIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsSearching(false);
  };

  const handleClear = () => {
    if (isSearching) {
      handleCancel();
    }
    setQuery('');
    setValidationError('');
    setApiError('');
    setResults(null);
    setSourceFilter('all');
    setMinSimilarity(0);
  };

  const returnedItems = useMemo(
    () => (Array.isArray(results?.items) ? results.items : []),
    [results]
  );

  const countsBySource = useMemo(() => {
    let transcript = 0;
    let note = 0;
    for (const item of returnedItems) {
      if (item.source_type === 'note') note += 1;
      else transcript += 1;
    }
    return {
      all: returnedItems.length,
      transcript,
      note,
    };
  }, [returnedItems]);

  const filteredItems = useMemo(() => {
    return returnedItems.filter((item) => {
      if (sourceFilter !== 'all' && item.source_type !== sourceFilter) {
        return false;
      }
      if (
        minSimilarity > 0 &&
        (typeof item.similarity !== 'number' || item.similarity < minSimilarity)
      ) {
        return false;
      }
      return true;
    });
  }, [returnedItems, sourceFilter, minSimilarity]);

  const groupedResults = useMemo(() => {
    const groupsMap = new Map();
    for (const item of filteredItems) {
      const isNote = item.source_type === 'note';
      const hasStartSec =
        typeof item.start_sec === 'number' && Number.isFinite(item.start_sec);
      const groupKey = isNote
        ? `note:${item.note_id || item.chunk_id}`
        : `recording:${item.recording_id || item.chunk_id}`;

      const resolvedTitle = isNote
        ? (item.note_id ? notesById.get(item.note_id) : '') ||
          extractNoteTitleFromChunk(item.content) ||
          (item.note_id ? `Note #${item.note_id}` : 'Saved Note')
        : item.recording_title ||
          (item.recording_id
            ? recordingsById.get(item.recording_id) ||
              `Recording #${item.recording_id}`
            : 'Recording Transcript');

      const targetHref = isNote
        ? item.note_id
          ? `/notes/${item.note_id}`
          : null
        : item.recording_id
        ? hasStartSec
          ? `/recordings/${item.recording_id}?t=${encodeURIComponent(
              Math.max(0, item.start_sec)
            )}`
          : `/recordings/${item.recording_id}`
        : null;

      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          groupKey,
          isNote,
          title: resolvedTitle,
          topSimilarity: item.similarity || 0,
          matches: [],
        });
      }
      const group = groupsMap.get(groupKey);
      if ((item.similarity || 0) > group.topSimilarity) {
        group.topSimilarity = item.similarity || 0;
      }
      group.matches.push({ item, targetHref, hasStartSec });
    }
    return Array.from(groupsMap.values());
  }, [filteredItems, notesById, recordingsById]);

  const navigableHrefs = useMemo(() => {
    const list = [];
    for (const group of groupedResults) {
      for (const m of group.matches) {
        list.push(m.targetHref);
      }
    }
    return list;
  }, [groupedResults]);

  const handleResultsKeyDown = (event) => {
    if (navigableHrefs.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setFocusedIndex((prev) =>
        prev < navigableHrefs.length - 1 ? prev + 1 : 0
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setFocusedIndex((prev) =>
        prev > 0 ? prev - 1 : navigableHrefs.length - 1
      );
    } else if (event.key === 'Enter' && focusedIndex >= 0) {
      const targetHref = navigableHrefs[focusedIndex];
      if (targetHref) {
        event.preventDefault();
        navigate(targetHref);
      }
    }
  };

  return (
    <div className="space-y-6" onKeyDown={handleResultsKeyDown}>
      <Card
        as="form"
        variant="ai"
        padding="md"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-sans text-xl font-semibold text-ink">
              Semantic Search
            </h2>
            <Badge variant="accent" dot>Meaning-based vector search</Badge>
          </div>
          <p className="text-xs sm:text-sm text-ink-secondary">
            Search your saved notes and completed recording transcripts by
            meaning rather than exact keywords.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search
              size={16}
              strokeWidth={1.75}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              maxLength={MAX_SEMANTIC_QUERY_LENGTH}
              disabled={isSearching}
              onChange={(e) => {
                setQuery(e.target.value);
                if (validationError) setValidationError('');
                if (apiError) setApiError('');
              }}
              placeholder="Search by meaning, topic, or question…"
              aria-label="Semantic search query"
              className="w-full min-h-[46px] bg-surface text-sm text-ink placeholder:text-ink-muted rounded-xl border border-border focus:border-accent pl-9 pr-9 py-2.5 disabled:opacity-60"
            />
            {query ? (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
              >
                <X size={15} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary shrink-0">
            <span>Max results</span>
            <select
              aria-label="Maximum search results"
              value={limit}
              disabled={isSearching}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="min-h-11 py-2 bg-sunken text-ink type-input rounded-xl border border-border px-2.5 focus:border-accent cursor-pointer disabled:opacity-60"
            >
              {RESULT_LIMIT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  Top {opt}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-2 shrink-0">
            {isSearching ? (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleCancel}
                className="min-h-[46px]"
              >
                Cancel
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              size="md"
              leftIcon={Search}
              loading={isSearching}
              className="w-full sm:w-auto min-h-[46px]"
            >
              {isSearching ? 'Searching…' : 'Search'}
            </Button>
          </div>
        </div>

        {validationError ? (
          <p
            role="alert"
            className="inline-flex items-center gap-1.5 text-xs text-danger-ink"
          >
            <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        ) : null}

        {!results && !isSearching ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-ink-muted">Try:</span>
            {STARTER_QUERIES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuery(example);
                  executeSearch(example, limit);
                }}
                className="px-2.5 py-1 rounded-full border border-border bg-sunken/70 text-xs text-ink-secondary hover:text-ink hover:border-accent/45 transition-[color,border-color] duration-150 cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>
        ) : null}
      </Card>

      {isSearching ? (
        <div
          aria-busy="true"
          aria-label="Running semantic search"
          className="space-y-3"
        >
          <div className="flex items-center gap-2 text-xs text-ink-secondary px-1">
            <Loader2
              size={15}
              strokeWidth={1.75}
              className="animate-spin text-accent"
              aria-hidden="true"
            />
            <span>Finding semantically related notes and transcript moments…</span>
          </div>
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="bg-surface border border-border rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-5 w-24" />
              </div>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          ))}
        </div>
      ) : null}

      {apiError ? (
        <div
          role="alert"
          className="bg-surface border border-danger/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              size={18}
              strokeWidth={1.75}
              className="text-danger-ink shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-ink">
                Semantic search unavailable
              </h3>
              <p className="text-sm text-danger-ink">{apiError}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={RefreshCw}
            onClick={() => executeSearch(query, limit)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {!isSearching && results ? (
        returnedItems.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={`No semantic matches for "${results.query}"`}
            description="No indexed note or completed transcript segments matched this query. Make sure recordings have completed transcriptions or notes have been saved."
            action={
              <Button variant="secondary" size="sm" onClick={handleClear}>
                Clear Search
              </Button>
            }
          />
        ) : (
          <section
            aria-label="Semantic search results"
            className="space-y-4 animate-studio-fade"
          >
            {/* Client-side result filter bar */}
            <Card padding="sm" className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-ink">
                  Showing {filteredItems.length} of {returnedItems.length} returned{' '}
                  {returnedItems.length === 1 ? 'match' : 'matches'} across{' '}
                  {groupedResults.length}{' '}
                  {groupedResults.length === 1 ? 'source' : 'sources'}
                </p>
                <p className="type-caption">
                  Filters apply locally · ArrowUp / ArrowDown + Enter to jump
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Filter returned matches by source type"
                  className="inline-flex items-center rounded-lg border border-border bg-sunken p-0.5"
                >
                  {SOURCE_FILTER_OPTIONS.map((opt) => {
                    const active = sourceFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setSourceFilter(opt.value);
                          setFocusedIndex(-1);
                        }}
                        className={[
                          'px-2.5 py-1 rounded-md text-xs font-medium transition-[color,background-color] duration-150 cursor-pointer',
                          active
                            ? 'bg-surface text-ink shadow-xs'
                            : 'text-ink-secondary hover:text-ink',
                        ].join(' ')}
                      >
                        {opt.label} ({countsBySource[opt.value]})
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Filter returned matches by minimum similarity"
                  value={minSimilarity}
                  onChange={(e) => {
                    setMinSimilarity(Number(e.target.value));
                    setFocusedIndex(-1);
                  }}
                  className="h-8 bg-surface text-xs text-ink rounded-lg border border-border px-2.5 focus:border-accent cursor-pointer"
                >
                  {SIMILARITY_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </Card>

            {filteredItems.length === 0 ? (
              <EmptyState
                firstRun={false}
                icon={Search}
                title="No returned matches meet these filters"
                description="Reset the local source or similarity filter above to view all returned results."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSourceFilter('all');
                      setMinSimilarity(0);
                    }}
                  >
                    Reset Local Filters
                  </Button>
                }
              />
            ) : (
              <div className="space-y-4">
                {(() => {
                  let flatCursor = -1;
                  return groupedResults.map((group) => (
                    <Card
                      as="article"
                      key={group.groupKey}
                      padding="md"
                      className="space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 pb-3">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <Badge variant={group.isNote ? 'neutral' : 'accent'} dot>
                            {group.isNote ? 'Note' : 'Recording'}
                          </Badge>
                          <h3 className="font-sans text-base font-semibold text-ink truncate max-w-full">
                            {group.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="type-label text-accent-hover tabular-nums">
                            {Math.round(Math.max(0, Math.min(1, group.topSimilarity)) * 100)}% top match
                          </span>
                          {group.matches.length > 1 ? (
                            <Badge variant="accent">
                              {group.matches.length} excerpts
                            </Badge>
                          ) : null}
                        </div>
                      </div>

                      <ul className="space-y-2.5">
                        {group.matches.map(({ item, targetHref, hasStartSec }) => {
                          flatCursor += 1;
                          const isFocusedRow = flatCursor === focusedIndex;
                          const similarityPct = Math.round(
                            Math.max(0, Math.min(1, item.similarity || 0)) * 100
                          );
                          const startLabel = hasStartSec
                            ? formatTimestampMmSs(item.start_sec)
                            : '';
                          const endLabel =
                            typeof item.end_sec === 'number' &&
                            Number.isFinite(item.end_sec)
                              ? formatTimestampMmSs(item.end_sec)
                              : '';
                          const excerpt = getCleanChunkExcerpt(item);

                          return (
                            <li
                              key={item.chunk_id}
                              className={[
                                'rounded-xl border p-3.5 space-y-2 transition-[border-color,background-color] duration-150',
                                isFocusedRow
                                  ? 'border-accent bg-accent-soft/45'
                                  : 'border-border bg-paper/55 hover:border-ink-muted/60',
                              ].join(' ')}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 type-caption">
                                  <span className="type-label text-accent-hover tabular-nums">
                                    {similarityPct}% match
                                  </span>
                                  {!group.isNote && hasStartSec ? (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-highlight-soft text-ink type-mono">
                                        <Clock
                                          size={11}
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                        <span>
                                          {startLabel}
                                          {endLabel ? ` – ${endLabel}` : ''}
                                        </span>
                                      </span>
                                    </>
                                  ) : null}
                                </div>

                                {targetHref ? (
                                  <Link
                                    to={targetHref}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border bg-surface hover:border-accent hover:text-accent-hover text-xs font-medium text-ink transition-[color,border-color] duration-150 shrink-0"
                                  >
                                    <span>
                                      {group.isNote
                                        ? 'Open Note'
                                        : hasStartSec
                                        ? `Play at ${startLabel}`
                                        : 'Open Recording'}
                                    </span>
                                    <ArrowRight
                                      size={13}
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  </Link>
                                ) : null}
                              </div>

                              <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-wrap break-words">
                                <HighlightedQueryTerms
                                  text={excerpt}
                                  query={results?.query || query}
                                />
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    </Card>
                  ));
                })()}
              </div>
            )}
          </section>
        )
      ) : null}
    </div>
  );
}
