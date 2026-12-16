import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  LocateFixed,
  Pencil,
  User,
  Volume2,
  X,
} from 'lucide-react';
import Button from '../ui/Button';
import Tooltip from '../ui/Tooltip';

const SPEAKER_BADGE_CLASSES = [
  'bg-sage-soft text-sage border-sage-border',
  'bg-accent-soft text-accent-hover border-accent/25',
  'bg-warning/15 text-ink border-warning/35',
  'bg-sunken text-ink-secondary border-border',
];

function getSpeakerBadgeClass(label, speakerIndexMap) {
  const idx = speakerIndexMap.get(label) ?? 0;
  return SPEAKER_BADGE_CLASSES[idx % SPEAKER_BADGE_CLASSES.length];
}

function scrollElementIntoClearView(el) {
  if (!el) return;
  const topClearance = window.innerWidth < 1024 ? 172 : 92;
  const rect = el.getBoundingClientRect();
  const scrollBehavior = window.matchMedia?.(
    '(prefers-reduced-motion: reduce)'
  ).matches
    ? 'auto'
    : 'smooth';

  if (rect.top < topClearance) {
    el.scrollIntoView({ behavior: scrollBehavior, block: 'start' });
  } else if (rect.bottom > window.innerHeight - 24) {
    el.scrollIntoView({ behavior: scrollBehavior, block: 'nearest' });
  }
}

export function formatTimestampMmSs(seconds = 0) {
  const safeSeconds =
    Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(text, trimmedQuery, isFocusedMatch) {
  if (typeof text !== 'string' || !text) return text;
  if (!trimmedQuery) return text;

  const pattern = new RegExp(`(${escapeRegExp(trimmedQuery)})`, 'gi');
  const parts = text.split(pattern);
  const needle = trimmedQuery.toLowerCase();

  return parts.map((part, idx) =>
    part.toLowerCase() === needle ? (
      <mark
        key={idx}
        className={[
          'rounded px-0.5',
          isFocusedMatch
            ? 'bg-accent text-white font-medium'
            : 'bg-warning/35 text-ink',
        ].join(' ')}
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export default function TranscriptSegments({
  segments = [],
  activeSegmentId = null,
  highlightedSegmentId = null,
  isPlaying = false,
  audioReady = false,
  selectedIds = [],
  savingSegmentId = null,
  translatedSegmentsById = null,
  translationTargetLanguage = '',
  translationDisplayMode = 'both',
  followAudio = true,
  onToggleFollowAudio,
  searchQuery = '',
  matchingSegmentIds = [],
  focusedMatchSegmentId = null,
  onToggleSelect,
  onSeek,
  onSaveSegment,
}) {
  const itemRefs = useRef(new Map());
  const lastScrolledIdRef = useRef(null);
  const prevFollowAudioRef = useRef(followAudio);

  const [editingId, setEditingId] = useState(null);
  const [draftText, setDraftText] = useState('');
  const [editError, setEditError] = useState('');

  // Reset inline editor if segment list changes away from editingId
  useEffect(() => {
    if (editingId !== null && !segments.some((s) => s.id === editingId)) {
      setEditingId(null);
      setDraftText('');
      setEditError('');
    }
  }, [segments, editingId]);

  // Smoothly scroll newly active or deep-linked segment into view when follow-audio is enabled
  useEffect(() => {
    const wasFollowing = prevFollowAudioRef.current;
    prevFollowAudioRef.current = followAudio;

    if (!followAudio) {
      lastScrolledIdRef.current = null;
      return;
    }

    if (!wasFollowing) {
      lastScrolledIdRef.current = null;
    }

    const shouldScroll =
      activeSegmentId != null &&
      (isPlaying ||
        activeSegmentId === highlightedSegmentId ||
        !wasFollowing);

    if (!shouldScroll) {
      if (!isPlaying) {
        lastScrolledIdRef.current = null;
      }
      return;
    }

    if (lastScrolledIdRef.current === activeSegmentId) return;
    lastScrolledIdRef.current = activeSegmentId;

    const el = itemRefs.current.get(activeSegmentId);
    scrollElementIntoClearView(el);
  }, [activeSegmentId, highlightedSegmentId, isPlaying, followAudio]);

  // Smoothly scroll focused search match into view when navigating matches
  useEffect(() => {
    if (focusedMatchSegmentId == null) return;
    const el = itemRefs.current.get(focusedMatchSegmentId);
    scrollElementIntoClearView(el);
  }, [focusedMatchSegmentId]);

  const speakerIndexMap = useMemo(() => {
    const map = new Map();
    if (!Array.isArray(segments)) return map;
    for (const seg of segments) {
      const label =
        typeof seg?.speaker_label === 'string' ? seg.speaker_label.trim() : '';
      if (label && !map.has(label)) {
        map.set(label, map.size);
      }
    }
    return map;
  }, [segments]);

  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }

  const selectedSet = new Set(selectedIds);
  const matchingSet = new Set(matchingSegmentIds);
  const trimmedSearchQuery = typeof searchQuery === 'string' ? searchQuery.trim() : '';
  const hasActiveTranslation = Boolean(
    translatedSegmentsById &&
      translationTargetLanguage &&
      translationDisplayMode !== 'original'
  );

  const startEditing = (segment) => {
    setEditingId(segment.id);
    setDraftText(segment.text || '');
    setEditError('');
  };

  const cancelEditing = () => {
    if (savingSegmentId !== null) return;
    setEditingId(null);
    setDraftText('');
    setEditError('');
  };

  const submitEdit = async (segment) => {
    if (savingSegmentId !== null) return;

    const trimmed = draftText.trim();
    if (!trimmed) {
      setEditError('Transcript text cannot be empty.');
      return;
    }
    if (trimmed.length > 10000) {
      setEditError('Transcript text must be 10,000 characters or less.');
      return;
    }

    setEditError('');
    try {
      await onSaveSegment?.(segment.id, trimmed);
      setEditingId(null);
      setDraftText('');
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg =
        typeof detail === 'string' && detail.trim()
          ? detail
          : Array.isArray(detail) && detail[0]?.msg
          ? detail[0].msg
          : !err?.response
          ? "Can't reach the server, try again."
          : 'Unable to update transcript segment.';
      setEditError(msg);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Timestamped segments
          </h3>
          <span className="text-xs text-ink-muted">
            Click timestamp to jump audio
          </span>
        </div>

        {typeof onToggleFollowAudio === 'function' ? (
          <Tooltip
            align="end"
            content={
              followAudio
                ? 'Pause automatic scrolling during playback'
                : 'Resume automatic scrolling to active segment'
            }
          >
            <button
              type="button"
              onClick={onToggleFollowAudio}
              aria-pressed={followAudio}
              className={[
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium transition-[background-color,border-color,color] duration-150 cursor-pointer',
                followAudio
                  ? 'bg-sage-soft border-sage-border text-sage'
                  : 'bg-surface border-border text-ink-secondary hover:text-ink hover:border-accent/40',
              ].join(' ')}
            >
              <LocateFixed size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Follow audio: {followAudio ? 'On' : 'Off'}</span>
            </button>
          </Tooltip>
        ) : null}
      </div>

      <ul className="bg-surface border border-border rounded-2xl divide-y divide-border overflow-hidden shadow-[var(--shadow-card)]">
        {segments.map((segment) => {
          const isActive = segment.id === activeSegmentId;
          const isActivePlaying = isActive && isPlaying;
          const isFocusedMatch = segment.id === focusedMatchSegmentId;
          const isSearchMatch = matchingSet.has(segment.id);
          const isSelected = selectedSet.has(segment.id);
          const isEditing = editingId === segment.id;
          const isSavingThis = savingSegmentId === segment.id;
          const timestampLabel = formatTimestampMmSs(segment.start_sec);
          const speakerLabel =
            typeof segment.speaker_label === 'string' &&
            segment.speaker_label.trim()
              ? segment.speaker_label.trim()
              : null;
          const translatedItem = hasActiveTranslation
            ? translatedSegmentsById[segment.id]
            : null;
          const translatedText =
            typeof translatedItem?.translated_text === 'string' &&
            translatedItem.translated_text.trim()
              ? translatedItem.translated_text.trim()
              : null;

          return (
            <li
              key={segment.id}
              ref={(node) => {
                if (node) {
                  itemRefs.current.set(segment.id, node);
                } else {
                  itemRefs.current.delete(segment.id);
                }
              }}
              data-segment-id={segment.id}
              data-active={isActive ? 'true' : 'false'}
              data-selected={isSelected ? 'true' : 'false'}
              className={[
                'relative scroll-mt-44 lg:scroll-mt-24 px-4 py-3.5 transition-[background-color,border-color] duration-150 ease-in-out',
                isActivePlaying
                  ? 'bg-accent-soft/90 border-l-[3px] border-l-accent'
                  : isActive
                  ? 'bg-accent-soft/55 border-l-[3px] border-l-accent/65'
                  : isFocusedMatch
                  ? 'bg-warning/15 ring-1 ring-inset ring-warning/50'
                  : isSearchMatch
                  ? 'bg-warning/5'
                  : isSelected
                  ? 'bg-elevated/80'
                  : 'hover:bg-sunken/55',
              ].join(' ')}
            >
              <div className="flex items-start gap-3">
                {/* Selection checkbox (independent from playback highlight) */}
                <div className="pt-1 shrink-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect?.(segment.id)}
                    aria-label={`Select segment at ${timestampLabel}`}
                    className="w-4 h-4 rounded border-border accent-accent cursor-pointer"
                  />
                </div>

                {/* Main segment body (seek button or inline editor) */}
                {isEditing ? (
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {timestampLabel}
                      </span>
                      {speakerLabel ? (
                        <span
                          className={[
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium leading-tight',
                            getSpeakerBadgeClass(speakerLabel, speakerIndexMap),
                          ].join(' ')}
                        >
                          <User size={11} strokeWidth={1.75} aria-hidden="true" />
                          <span>{speakerLabel}</span>
                        </span>
                      ) : null}
                      <span className="text-xs text-ink-secondary">
                        Editing segment
                      </span>
                    </div>

                    <textarea
                      aria-label={`Edit segment text at ${timestampLabel}`}
                      rows={3}
                      value={draftText}
                      disabled={isSavingThis}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        if (editError) setEditError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEditing();
                        }
                      }}
                      className="w-full bg-surface text-ink text-sm sm:text-base leading-[1.7] rounded-lg border border-border focus:border-accent p-2.5 resize-y"
                      autoFocus
                    />

                    {editError ? (
                      <p
                        role="alert"
                        className="inline-flex items-center gap-1.5 text-xs text-danger"
                      >
                        <AlertCircle
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{editError}</span>
                      </p>
                    ) : null}

                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={X}
                        onClick={cancelEditing}
                        disabled={isSavingThis}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={Check}
                        loading={isSavingThis}
                        onClick={() => submitEdit(segment)}
                      >
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSeek?.(segment.start_sec)}
                      disabled={!audioReady}
                      title={
                        audioReady
                          ? `Play from ${timestampLabel}`
                          : 'Audio is still loading'
                      }
                      className="group flex-1 min-w-0 flex items-start gap-3 text-left rounded-lg cursor-pointer disabled:cursor-default"
                    >
                      <span
                        className={[
                          'font-mono text-xs tabular-nums shrink-0 inline-flex items-center gap-1 px-2 py-0.5 mt-0.5 rounded-md border transition-[background-color,border-color,color] duration-150',
                          isActivePlaying
                            ? 'bg-accent text-white border-accent font-semibold shadow-xs'
                            : isActive
                            ? 'bg-surface border-accent/45 text-accent-hover font-semibold'
                            : 'bg-sunken/80 border-border text-ink-muted group-hover:border-accent/40 group-hover:text-ink',
                        ].join(' ')}
                      >
                        {isActive ? (
                          <Volume2
                            size={12}
                            strokeWidth={2}
                            className={
                              isActivePlaying ? 'motion-safe:animate-pulse' : ''
                            }
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>{timestampLabel}</span>
                      </span>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        {speakerLabel || isActive ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {speakerLabel ? (
                              <span
                                className={[
                                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium leading-tight',
                                  getSpeakerBadgeClass(
                                    speakerLabel,
                                    speakerIndexMap
                                  ),
                                ].join(' ')}
                              >
                                <User
                                  size={11}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>{speakerLabel}</span>
                              </span>
                            ) : null}
                            {isActive ? (
                              <span className="font-mono text-[10px] uppercase tracking-wider text-accent-hover font-semibold">
                                {isActivePlaying ? 'Playing' : 'Paused here'}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        {translationDisplayMode === 'translated' &&
                        hasActiveTranslation ? (
                          translatedText ? (
                            <p className="text-sm sm:text-base leading-[1.7] text-ink break-words">
                              {renderHighlightedText(
                                translatedText,
                                trimmedSearchQuery,
                                isFocusedMatch
                              )}
                            </p>
                          ) : (
                            <p className="text-xs italic text-ink-muted">
                              No translated text for this segment.
                            </p>
                          )
                        ) : (
                          <>
                            <p className="text-sm sm:text-base leading-[1.7] text-ink break-words">
                              {renderHighlightedText(
                                segment.text,
                                trimmedSearchQuery,
                                isFocusedMatch
                              )}
                            </p>
                            {hasActiveTranslation &&
                            translationDisplayMode === 'both' ? (
                              <div className="pt-1.5 border-t border-border/60">
                                {translatedText ? (
                                  <p className="text-sm leading-[1.6] text-ink-secondary break-words">
                                    <span className="font-mono text-[10px] uppercase tracking-wider text-sage mr-1.5">
                                      {translationTargetLanguage}
                                    </span>
                                    {renderHighlightedText(
                                      translatedText,
                                      trimmedSearchQuery,
                                      isFocusedMatch
                                    )}
                                  </p>
                                ) : (
                                  <p className="text-xs italic text-ink-muted">
                                    Translation not available for this segment.
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => startEditing(segment)}
                      disabled={savingSegmentId !== null}
                      aria-label={`Edit segment at ${timestampLabel}`}
                      title="Edit segment text"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-[color,background-color] duration-150 ease-in-out cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Pencil
                        size={16}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
