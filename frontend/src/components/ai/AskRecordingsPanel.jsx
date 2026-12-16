import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  ChevronDown,
  ChevronUp,
  Clock,
  Eraser,
  FileText,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  askRecordings,
  extractAiApiError,
  isAiRequestCanceled,
  MAX_ASK_QUESTION_LENGTH,
} from '../../api/aiWorkspace';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { formatTimestampMmSs } from '../transcription/TranscriptSegments';

const SOURCE_DEPTH_OPTIONS = [3, 5, 8, 10];
const SUGGESTED_QUESTIONS = [
  'What action items or deadlines were mentioned?',
  'Summarize the main decisions from my recent notes and recordings.',
  'What topics came up most frequently?',
];

const CITATION_REGEX = /\[Source\s+(\d+)(?:\s*\|\s*([^\]]+))?\]/gi;

function buildSourceHref(source) {
  if (!source || typeof source !== 'object') return null;

  if (source.source_type === 'note' || (!source.recording_id && source.note_id)) {
    return source.note_id ? `/notes/${source.note_id}` : null;
  }

  if (source.recording_id) {
    const hasStartSec =
      typeof source.start_sec === 'number' && Number.isFinite(source.start_sec);
    return hasStartSec
      ? `/recordings/${source.recording_id}?t=${encodeURIComponent(
          Math.max(0, source.start_sec)
        )}`
      : `/recordings/${source.recording_id}`;
  }

  return null;
}

function getSourceTitle(source, notesById, recordingsById) {
  if (!source) return 'Source';
  if (source.source_type === 'note' || (!source.recording_id && source.note_id)) {
    if (source.note_id && notesById.get(source.note_id)) {
      return notesById.get(source.note_id);
    }
    const titleMatch =
      typeof source.content === 'string'
        ? source.content.match(/^Title:\s*(.+?)(?:\r?\n|$)/)
        : null;
    if (titleMatch?.[1]?.trim()) return titleMatch[1].trim();
    return source.note_id ? `Note #${source.note_id}` : 'Saved Note';
  }

  return (
    source.recording_title ||
    (source.recording_id ? recordingsById.get(source.recording_id) : '') ||
    (source.recording_id ? `Recording #${source.recording_id}` : 'Recording')
  );
}

function renderBoldAndPlain(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={idx} className="font-semibold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <Fragment key={idx}>{part}</Fragment>
    )
  );
}

/**
 * Renders AI answer text with strict mapping from [Source N] / [Source N | MM:SS - MM:SS]
 * tokens to the backend's returned `sources` array. Out-of-range or unlinked citations
 * are left as plain text.
 */
function renderAnswerWithCitations(answer, sources, notesById, recordingsById) {
  const lines = String(answer || '').replace(/\r\n/g, '\n').split('\n');

  const renderLineTokens = (line) => {
    const nodes = [];
    let lastIndex = 0;
    CITATION_REGEX.lastIndex = 0;
    let match;

    while ((match = CITATION_REGEX.exec(line)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(
          <Fragment key={`t-${lastIndex}`}>
            {renderBoldAndPlain(line.slice(lastIndex, match.index))}
          </Fragment>
        );
      }

      const rawToken = match[0];
      const sourceNum = Number(match[1]);
      const source =
        Number.isInteger(sourceNum) &&
        sourceNum >= 1 &&
        Array.isArray(sources) &&
        sourceNum <= sources.length
          ? sources[sourceNum - 1]
          : null;

      const href = source ? buildSourceHref(source) : null;

      if (!source || !href) {
        // Invalid or out-of-range citation stays plain text
        nodes.push(<Fragment key={`p-${match.index}`}>{rawToken}</Fragment>);
      } else {
        const isRecording = Boolean(source.recording_id);
        const hasStart =
          isRecording &&
          typeof source.start_sec === 'number' &&
          Number.isFinite(source.start_sec);
        const title = getSourceTitle(source, notesById, recordingsById);

        nodes.push(
          <Link
            key={`c-${match.index}`}
            to={href}
            title={
              hasStart
                ? `Jump to ${title} at ${formatTimestampMmSs(source.start_sec)}`
                : `Open ${title}`
            }
            className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 rounded-md border border-accent/35 bg-accent-soft/80 text-accent-hover font-mono text-[11px] font-medium hover:bg-accent hover:text-white transition-[background-color,color,border-color] duration-150 align-baseline"
          >
            {isRecording ? (
              <AudioLines size={11} strokeWidth={2} aria-hidden="true" />
            ) : (
              <FileText size={11} strokeWidth={2} aria-hidden="true" />
            )}
            <span>
              Source {sourceNum}
              {hasStart ? ` · ${formatTimestampMmSs(source.start_sec)}` : ''}
            </span>
          </Link>
        );
      }

      lastIndex = match.index + rawToken.length;
    }

    if (lastIndex < line.length) {
      nodes.push(
        <Fragment key={`t-end-${lastIndex}`}>
          {renderBoldAndPlain(line.slice(lastIndex))}
        </Fragment>
      );
    }

    return nodes;
  };

  return (
    <div className="space-y-2.5 text-sm sm:text-[15px] leading-[1.7] text-ink">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return null;

        const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span
                aria-hidden="true"
                className="mt-2 w-1.5 h-1.5 rounded-full bg-accent shrink-0"
              />
              <span className="break-words">{renderLineTokens(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <p key={idx} className="break-words">
            {renderLineTokens(rawLine)}
          </p>
        );
      })}
    </div>
  );
}

export default function AskRecordingsPanel({
  notesById = new Map(),
  recordingsById = new Map(),
}) {
  const [question, setQuestion] = useState('');
  const [limit, setLimit] = useState(5);
  const [turns, setTurns] = useState([]);
  const [expandedSourcesByTurn, setExpandedSourcesByTurn] = useState({});
  const [isAsking, setIsAsking] = useState(false);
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

  const submitQuestion = async (rawQuestion = question) => {
    const cleaned = typeof rawQuestion === 'string' ? rawQuestion.trim() : '';
    if (!cleaned) {
      setValidationError(
        'Enter a question about your saved notes or recordings.'
      );
      return;
    }
    if (cleaned.length > MAX_ASK_QUESTION_LENGTH) {
      setValidationError(
        `Question cannot exceed ${MAX_ASK_QUESTION_LENGTH.toLocaleString()} characters.`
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
    setIsAsking(true);

    try {
      const data = await askRecordings(
        { question: cleaned, limit },
        { signal: controller.signal }
      );

      if (controller.signal.aborted || requestIdRef.current !== currentId) {
        return;
      }

      const nextTurn = {
        id: `${Date.now()}-${currentId}`,
        question: data?.question || cleaned,
        answer: typeof data?.answer === 'string' ? data.answer : '',
        sources: Array.isArray(data?.sources) ? data.sources : [],
        totalSources:
          typeof data?.total_sources === 'number'
            ? data.total_sources
            : Array.isArray(data?.sources)
            ? data.sources.length
            : 0,
      };

      setTurns((prev) => [...prev, nextTurn]);
      setQuestion('');
    } catch (err) {
      if (isAiRequestCanceled(err) || controller.signal.aborted) return;
      if (requestIdRef.current !== currentId) return;
      if (err?.response?.status === 401) return;

      setApiError(
        extractAiApiError(
          err,
          'Unable to answer your question right now. Please try again.'
        )
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (requestIdRef.current === currentId) {
        setIsAsking(false);
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submitQuestion(question);
  };

  const handleCancel = () => {
    requestIdRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsAsking(false);
  };

  const handleClearSession = () => {
    if (isAsking) return;
    setTurns([]);
    setExpandedSourcesByTurn({});
    setApiError('');
    setValidationError('');
  };

  const toggleSourcesExpanded = (turnId) => {
    setExpandedSourcesByTurn((prev) => ({
      ...prev,
      [turnId]: !(prev[turnId] ?? true),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Question Input */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-surface border border-border rounded-2xl p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-xl font-semibold text-ink">
                Ask My Recordings
              </h2>
              <Badge variant="accent">Grounded RAG Q&amp;A</Badge>
            </div>
            <p className="text-xs sm:text-sm text-ink-secondary">
              Ask a question across your notes and completed transcripts. Each
              question runs an independent lookup grounded strictly in retrieved
              excerpts.
            </p>
          </div>

          {turns.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={Eraser}
              disabled={isAsking}
              onClick={handleClearSession}
              title="Clears only this session view; saved notes and recordings are untouched"
            >
              Clear session
            </Button>
          ) : null}
        </div>

        <div className="space-y-2">
          <textarea
            rows={3}
            value={question}
            maxLength={MAX_ASK_QUESTION_LENGTH}
            disabled={isAsking}
            onChange={(e) => {
              setQuestion(e.target.value);
              if (validationError) setValidationError('');
              if (apiError) setApiError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                submitQuestion(question);
              }
            }}
            placeholder="Ask a question about your notes or recordings (e.g., What decisions were agreed on?)…"
            aria-label="Question for Ask My Recordings"
            className="w-full bg-surface text-sm text-ink placeholder:text-ink-muted rounded-xl border border-border focus:border-accent p-3 resize-y min-h-[88px] disabled:opacity-60"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-ink-secondary">
                <span>Sources per answer</span>
                <select
                  aria-label="Maximum sources per answer"
                  value={limit}
                  disabled={isAsking}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="h-8 bg-sunken text-ink font-mono text-xs rounded-lg border border-border px-2 focus:border-accent cursor-pointer disabled:opacity-60"
                >
                  {SOURCE_DEPTH_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Up to {opt}
                    </option>
                  ))}
                </select>
              </label>

              <span className="hidden sm:inline font-mono text-[11px] text-ink-muted">
                Ctrl/Cmd + Enter to ask
              </span>
            </div>

            <span className="font-mono tabular-nums text-ink-muted">
              {question.length.toLocaleString()} /{' '}
              {MAX_ASK_QUESTION_LENGTH.toLocaleString()}
            </span>
          </div>
        </div>

        {validationError ? (
          <p
            role="alert"
            className="inline-flex items-center gap-1.5 text-xs text-danger"
          >
            <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        ) : null}

        {apiError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/35 bg-danger/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 text-xs text-danger">
              <AlertCircle
                size={16}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{apiError}</span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => submitQuestion(question)}
            >
              Retry
            </Button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border">
          <span className="text-[11px] text-ink-muted">
            Session history clears when you leave or click Clear session.
          </span>

          <div className="flex items-center gap-2">
            {isAsking ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleCancel}
              >
                Cancel
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              size="md"
              leftIcon={Send}
              loading={isAsking}
              className="min-h-[44px] sm:min-h-0"
            >
              {isAsking ? 'Searching & Answering…' : 'Ask Recordings'}
            </Button>
          </div>
        </div>
      </form>

      {/* Active loading card */}
      {isAsking ? (
        <div
          role="status"
          aria-live="polite"
          className="bg-surface border border-border rounded-2xl p-5 shadow-[var(--shadow-card)] flex items-center gap-3 text-sm text-ink-secondary"
        >
          <Loader2
            size={18}
            strokeWidth={1.75}
            className="animate-spin text-accent shrink-0"
            aria-hidden="true"
          />
          <span>
            Retrieving relevant transcript &amp; note sources and composing an
            answer…
          </span>
        </div>
      ) : null}

      {/* Conversation session turns or Empty Starter State */}
      {turns.length === 0 && !isAsking ? (
        <div className="space-y-4">
          <EmptyState
            icon={MessageSquare}
            title="Ask a question about your audio & notes"
            description="Get answers grounded directly in your recordings and notes, complete with clickable timestamp citations."
          />

          <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 space-y-2.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              Example questions
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuestion(sample);
                    submitQuestion(sample);
                  }}
                  className="text-left px-3 py-2 rounded-xl border border-border bg-sunken/70 text-xs text-ink-secondary hover:text-ink hover:border-accent/40 transition-[color,border-color] duration-150 cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {turns.length > 0 ? (
        <div className="space-y-5" aria-label="Q&A session transcript">
          {turns.map((turn) => {
            const sourcesExpanded = expandedSourcesByTurn[turn.id] ?? true;

            return (
              <article
                key={turn.id}
                className="bg-surface border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden animate-studio-fade"
              >
                {/* User question */}
                <div className="bg-sunken/75 border-b border-border px-5 py-3.5 flex items-start gap-2.5">
                  <MessageSquare
                    size={16}
                    strokeWidth={1.75}
                    className="text-ink-muted shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-ink break-words">
                    {turn.question}
                  </p>
                </div>

                {/* Generated AI Answer */}
                <div className="p-5 space-y-3 border-b border-border/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="accent">
                      <Sparkles size={12} strokeWidth={1.75} aria-hidden="true" />
                      <span>AI-Generated Answer</span>
                    </Badge>
                    <span className="text-[11px] text-ink-muted">
                      {turn.totalSources > 0
                        ? `Based strictly on ${turn.totalSources} retrieved ${
                            turn.totalSources === 1 ? 'source' : 'sources'
                          }`
                        : 'No matching sources found'}
                    </span>
                  </div>

                  {renderAnswerWithCitations(
                    turn.answer,
                    turn.sources,
                    notesById,
                    recordingsById
                  )}

                  {turn.totalSources === 0 ? (
                    <p className="text-xs text-ink-muted italic pt-1">
                      Tip: Verify your recordings have completed transcriptions
                      or save notes first so they can be indexed for Q&amp;A.
                    </p>
                  ) : null}
                </div>

                {/* Retrieved Sources Referenced */}
                {turn.sources.length > 0 ? (
                  <div className="bg-paper/60 px-5 py-3.5 space-y-3">
                    <button
                      type="button"
                      onClick={() => toggleSourcesExpanded(turn.id)}
                      aria-expanded={sourcesExpanded}
                      className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold uppercase tracking-wider text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                    >
                      <span>
                        Retrieved Source Excerpts ({turn.sources.length})
                      </span>
                      {sourcesExpanded ? (
                        <ChevronUp size={15} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>

                    {sourcesExpanded ? (
                      <ul className="space-y-2.5">
                        {turn.sources.map((src, idx) => {
                          const srcNum = idx + 1;
                          const isNote =
                            src.source_type === 'note' ||
                            (!src.recording_id && Boolean(src.note_id));
                          const title = getSourceTitle(
                            src,
                            notesById,
                            recordingsById
                          );
                          const href = buildSourceHref(src);
                          const hasStart =
                            !isNote &&
                            typeof src.start_sec === 'number' &&
                            Number.isFinite(src.start_sec);
                          const hasEnd =
                            !isNote &&
                            typeof src.end_sec === 'number' &&
                            Number.isFinite(src.end_sec);
                          const similarityPct = Math.round(
                            Math.max(0, Math.min(1, src.similarity || 0)) * 100
                          );
                          const excerpt =
                            typeof src.content === 'string'
                              ? isNote
                                ? src.content
                                    .trim()
                                    .replace(/^Title:\s*.+?(?:\r?\n){1,2}/, '')
                                : src.content.trim()
                              : '';

                          return (
                            <li
                              key={`${turn.id}-${src.chunk_id}-${srcNum}`}
                              className="rounded-xl border border-border bg-surface p-3.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <Badge variant="neutral">
                                    Source {srcNum}
                                  </Badge>
                                  <Badge variant={isNote ? 'neutral' : 'sage'}>
                                    {isNote ? 'Note' : 'Transcript'}
                                  </Badge>
                                  <Badge variant="neutral">
                                    {similarityPct}% match
                                  </Badge>
                                  {hasStart ? (
                                    <Badge variant="accent">
                                      <Clock
                                        size={11}
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                      <span className="font-mono tabular-nums">
                                        {formatTimestampMmSs(src.start_sec)}
                                        {hasEnd
                                          ? ` – ${formatTimestampMmSs(src.end_sec)}`
                                          : ''}
                                      </span>
                                    </Badge>
                                  ) : null}
                                  <span className="text-xs font-medium text-ink truncate max-w-[240px]">
                                    {title}
                                  </span>
                                </div>

                                {href ? (
                                  <Link
                                    to={href}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-hover transition-[color] duration-150 shrink-0"
                                  >
                                    <span>
                                      {isNote
                                        ? 'Open Note'
                                        : hasStart
                                        ? `Jump to ${formatTimestampMmSs(
                                            src.start_sec
                                          )}`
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

                              <p className="text-xs leading-relaxed text-ink-secondary whitespace-pre-wrap break-words">
                                {excerpt}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
