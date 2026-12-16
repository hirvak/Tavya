import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AudioLines,
  CheckSquare,
  CornerDownLeft,
  FilePlus2,
  FileText,
  Home,
  Keyboard,
  Loader2,
  MessageSquare,
  Mic,
  Moon,
  Pencil,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { fetchNotes } from '../../api/notes';
import { fetchRecordings } from '../../api/recordings';
import { useTheme } from '../../hooks/useTheme';
import { formatDurationMs } from '../../lib/audio';
import { formatNoteDate } from '../../lib/formatDate';
import Badge from '../ui/Badge';

const MAX_RECENT_ITEMS = 5;

function parseRouteId(pathname, prefix) {
  if (!pathname.startsWith(prefix)) return null;
  const remainder = pathname.slice(prefix.length);
  const firstSegment = remainder.split('/')[0];
  const parsed = Number(firstSegment);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function CommandPalette({
  isOpen,
  onClose,
  onOpenShortcuts,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();

  const dialogTitleId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentNotes, setRecentNotes] = useState([]);
  const [recentRecordings, setRecentRecordings] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [recentError, setRecentError] = useState(false);

  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const itemRefs = useRef(new Map());
  const previousFocusRef = useRef(null);
  const navigatedOnCloseRef = useRef(false);
  const fetchAbortRef = useRef(null);
  const isFetchingRef = useRef(false);

  const closePalette = useCallback(
    ({ viaNavigation = false } = {}) => {
      navigatedOnCloseRef.current = viaNavigation;
      onClose?.();
    },
    [onClose]
  );

  // Focus capture, body scroll lock, focus restoration, and lazy recent-item fetch
  useEffect(() => {
    if (!isOpen) return undefined;

    navigatedOnCloseRef.current = false;
    previousFocusRef.current = document.activeElement;
    setQuery('');
    setActiveIndex(0);
    setRecentError(false);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    if (!isFetchingRef.current) {
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      isFetchingRef.current = true;
      setLoadingRecent(true);

      Promise.allSettled([
        fetchNotes({ signal: controller.signal }),
        fetchRecordings({ signal: controller.signal }),
      ]).then(([notesRes, recordingsRes]) => {
        if (fetchAbortRef.current === controller) {
          fetchAbortRef.current = null;
        }
        isFetchingRef.current = false;

        if (controller.signal.aborted) return;

        let hadFailure = false;
        if (notesRes.status === 'fulfilled') {
          setRecentNotes(Array.isArray(notesRes.value) ? notesRes.value : []);
        } else if (notesRes.reason?.name !== 'CanceledError') {
          hadFailure = true;
        }

        if (recordingsRes.status === 'fulfilled') {
          setRecentRecordings(
            Array.isArray(recordingsRes.value) ? recordingsRes.value : []
          );
        } else if (recordingsRes.reason?.name !== 'CanceledError') {
          hadFailure = true;
        }

        setRecentError(hadFailure);
        setLoadingRecent(false);
      });
    }

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.body.style.overflow = previousOverflow;

      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
        fetchAbortRef.current = null;
        isFetchingRef.current = false;
      }

      if (
        !navigatedOnCloseRef.current &&
        previousFocusRef.current instanceof HTMLElement &&
        previousFocusRef.current.isConnected
      ) {
        previousFocusRef.current.focus();
      }
      navigatedOnCloseRef.current = false;
    };
  }, [isOpen]);

  const contextCommands = useMemo(() => {
    const pathname = location.pathname;
    const noteId = parseRouteId(pathname, '/notes/');
    const recordingId = parseRouteId(pathname, '/recordings/');

    if (noteId && !pathname.endsWith('/edit')) {
      return [
        {
          id: `ctx-edit-note-${noteId}`,
          group: 'On This Page',
          label: 'Edit this note',
          meta: `Note #${noteId}`,
          keywords: 'edit note update',
          icon: Pencil,
          action: () => navigate(`/notes/${noteId}/edit`),
        },
        {
          id: `ctx-extract-note-${noteId}`,
          group: 'On This Page',
          label: 'Extract action items from this note',
          meta: 'AI Workspace',
          keywords: 'action items tasks extract ai',
          icon: CheckSquare,
          action: () =>
            navigate('/ai-workspace?tool=action_items', {
              state: {
                prefillTool: 'action_items',
                prefillSourceType: 'note',
                prefillSourceId: noteId,
              },
            }),
        },
      ];
    }

    if (recordingId) {
      return [
        {
          id: `ctx-extract-rec-${recordingId}`,
          group: 'On This Page',
          label: 'Extract action items from this recording',
          meta: 'AI Workspace',
          keywords: 'action items tasks extract transcript ai',
          icon: CheckSquare,
          action: () =>
            navigate('/ai-workspace?tool=action_items', {
              state: {
                prefillTool: 'action_items',
                prefillSourceType: 'recording',
                prefillSourceId: recordingId,
              },
            }),
        },
        {
          id: `ctx-back-library-${recordingId}`,
          group: 'On This Page',
          label: 'Back to Audio Library',
          meta: 'Recordings',
          keywords: 'library recordings list',
          icon: AudioLines,
          action: () => navigate('/library'),
        },
      ];
    }

    if (pathname === '/ai-workspace') {
      return [
        {
          id: 'ctx-ai-ask',
          group: 'On This Page',
          label: 'Switch to Ask My Recordings',
          meta: 'Grounded Q&A',
          keywords: 'rag ask questions recordings',
          icon: MessageSquare,
          action: () => navigate('/ai-workspace?tool=ask'),
        },
        {
          id: 'ctx-ai-semantic',
          group: 'On This Page',
          label: 'Switch to Semantic Search',
          meta: 'Vector search',
          keywords: 'semantic search meaning',
          icon: Search,
          action: () => navigate('/ai-workspace?tool=semantic'),
        },
      ];
    }

    return [];
  }, [location.pathname, navigate]);

  const staticCommands = useMemo(
    () => [
      // Quick Actions
      {
        id: 'qa-new-note',
        group: 'Quick Actions',
        label: 'New Note',
        meta: 'Create',
        keywords: 'create add write note',
        icon: FilePlus2,
        action: () => navigate('/notes/new'),
      },
      {
        id: 'qa-start-recording',
        group: 'Quick Actions',
        label: 'Start Voice Recording',
        meta: 'Audio Recorder',
        keywords: 'mic microphone record audio',
        icon: Mic,
        action: () => navigate('/record'),
      },
      {
        id: 'qa-upload-audio',
        group: 'Quick Actions',
        label: 'Upload Audio File',
        meta: 'Audio Library',
        keywords: 'upload import mp3 wav m4a webm',
        icon: Upload,
        action: () => navigate('/library'),
      },
      {
        id: 'qa-ask-recordings',
        group: 'Quick Actions',
        label: 'Ask My Recordings',
        meta: 'AI Q&A',
        keywords: 'ask rag question ai search',
        icon: MessageSquare,
        action: () => navigate('/ai-workspace?tool=ask'),
      },
      {
        id: 'qa-semantic-search',
        group: 'Quick Actions',
        label: 'Semantic Search',
        meta: 'AI Search',
        keywords: 'semantic vector search meaning',
        icon: Search,
        action: () => navigate('/ai-workspace?tool=semantic'),
      },
      {
        id: 'qa-toggle-theme',
        group: 'Quick Actions',
        label: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        meta: 'Appearance',
        keywords: 'theme dark light appearance mode',
        icon: isDark ? Sun : Moon,
        isInstant: true,
        action: () => toggleTheme(),
      },
      {
        id: 'qa-shortcuts',
        group: 'Quick Actions',
        label: 'Keyboard Shortcuts',
        meta: '?',
        keywords: 'shortcuts help hotkeys keys',
        icon: Keyboard,
        isInstant: true,
        action: () => onOpenShortcuts?.(),
      },

      // Navigation
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        label: 'Dashboard',
        meta: 'Home',
        keywords: 'home overview stats',
        icon: Home,
        action: () => navigate('/'),
      },
      {
        id: 'nav-notes',
        group: 'Navigation',
        label: 'My Notes',
        meta: 'All notes',
        keywords: 'notes list',
        icon: FileText,
        action: () => navigate('/notes'),
      },
      {
        id: 'nav-favourites',
        group: 'Navigation',
        label: 'Favourite Notes',
        meta: 'Starred',
        keywords: 'starred favourites notes',
        icon: Star,
        action: () => navigate('/notes?favourite=true'),
      },
      {
        id: 'nav-ai-workspace',
        group: 'Navigation',
        label: 'AI Workspace',
        meta: '9 AI tools',
        keywords: 'ai notes summary flashcards quiz rewrite translate action items',
        icon: Sparkles,
        action: () => navigate('/ai-workspace'),
      },
      {
        id: 'nav-library',
        group: 'Navigation',
        label: 'Audio Library',
        meta: 'Recordings',
        keywords: 'audio recordings library',
        icon: AudioLines,
        action: () => navigate('/library'),
      },
      {
        id: 'nav-tts',
        group: 'Navigation',
        label: 'Text to Speech',
        meta: 'Audio Studio',
        keywords: 'tts speech voice generate',
        icon: Volume2,
        action: () => navigate('/text-to-speech'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Settings',
        meta: 'Preferences',
        keywords: 'account settings profile',
        icon: Settings,
        action: () => navigate('/settings'),
      },
    ],
    [isDark, navigate, onOpenShortcuts, toggleTheme]
  );

  const dynamicCommands = useMemo(() => {
    const needle = query.trim().toLowerCase();

    const matchedNotes = recentNotes.filter((note) => {
      if (!needle) return true;
      const titleMatch = (note.title || '').toLowerCase().includes(needle);
      const tagMatch =
        Array.isArray(note.tags) &&
        note.tags.some((t) => (t.name || '').toLowerCase().includes(needle));
      return titleMatch || tagMatch;
    });

    const noteCommands = matchedNotes.slice(0, MAX_RECENT_ITEMS).map((note) => ({
      id: `note-${note.id}`,
      group: 'Recent Notes',
      label: note.title || `Note #${note.id}`,
      meta: formatNoteDate(note.updated_at || note.created_at),
      badge: note.is_favourite ? 'Favourite' : null,
      icon: FileText,
      action: () => navigate(`/notes/${note.id}`),
    }));

    const matchedRecordings = recentRecordings.filter((rec) => {
      if (!needle) return true;
      const titleMatch = (rec.title || '').toLowerCase().includes(needle);
      const statusMatch = (rec.transcription_status || '')
        .toLowerCase()
        .includes(needle);
      return titleMatch || statusMatch;
    });

    const recordingCommands = matchedRecordings
      .slice(0, MAX_RECENT_ITEMS)
      .map((rec) => ({
        id: `rec-${rec.id}`,
        group: 'Recent Recordings',
        label: rec.title || `Recording #${rec.id}`,
        meta: `${formatNoteDate(rec.created_at)} · ${formatDurationMs(
          Math.round((rec.duration || 0) * 1000)
        )}`,
        badge: rec.transcription_status || null,
        icon: AudioLines,
        action: () => navigate(`/recordings/${rec.id}`),
      }));

    return [...noteCommands, ...recordingCommands];
  }, [navigate, query, recentNotes, recentRecordings]);

  const visibleCommands = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const localPool = [...contextCommands, ...staticCommands].filter((cmd) => {
      if (!needle) return true;
      return (
        cmd.label.toLowerCase().includes(needle) ||
        (cmd.meta || '').toLowerCase().includes(needle) ||
        (cmd.keywords || '').toLowerCase().includes(needle) ||
        cmd.group.toLowerCase().includes(needle)
      );
    });
    return [...localPool, ...dynamicCommands];
  }, [contextCommands, dynamicCommands, query, staticCommands]);

  const groupedCommands = useMemo(() => {
    const groups = [];
    const indexByGroup = new Map();

    visibleCommands.forEach((cmd, flatIndex) => {
      let bucket = indexByGroup.get(cmd.group);
      if (!bucket) {
        bucket = { title: cmd.group, items: [] };
        indexByGroup.set(cmd.group, bucket);
        groups.push(bucket);
      }
      bucket.items.push({ ...cmd, flatIndex });
    });

    return groups;
  }, [visibleCommands]);

  const safeActiveIndex =
    visibleCommands.length > 0
      ? Math.min(activeIndex, visibleCommands.length - 1)
      : -1;
  const activeCommand =
    safeActiveIndex >= 0 ? visibleCommands[safeActiveIndex] : null;

  useEffect(() => {
    if (!activeCommand) return;
    const node = itemRefs.current.get(activeCommand.id);
    if (node) {
      const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)')
        .matches
        ? 'auto'
        : 'nearest';
      node.scrollIntoView({ block: 'nearest', behavior });
    }
  }, [activeCommand]);

  const runCommand = useCallback(
    (cmd) => {
      if (!cmd) return;
      closePalette({ viaNavigation: !cmd.isInstant });
      cmd.action();
    },
    [closePalette]
  );

  // Dialog keyboard navigation & focus trapping
  const handleDialogKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePalette({ viaNavigation: false });
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = Array.from(
        dialogRef.current.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);

      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (visibleCommands.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleCommands.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + visibleCommands.length) % visibleCommands.length
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(visibleCommands.length - 1);
    } else if (event.key === 'Enter' && activeCommand) {
      if (document.activeElement === inputRef.current) {
        event.preventDefault();
        runCommand(activeCommand);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-4 pt-12 sm:pt-20 bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby={dialogTitleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closePalette({ viaNavigation: false });
        }
      }}
      onKeyDown={handleDialogKeyDown}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-xl bg-surface border border-border rounded-2xl shadow-[var(--shadow-overlay)] overflow-hidden animate-studio-scale flex flex-col max-h-[80vh]"
      >
        <h2 id={dialogTitleId} className="sr-only">
          Command Palette
        </h2>

        {/* Search input header */}
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3 shrink-0">
          <Search
            size={18}
            strokeWidth={1.75}
            className="text-ink-muted shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeCommand ? activeCommand.id : undefined}
            aria-label="Type a command or search recent notes and recordings"
            placeholder="Jump to note, recording, AI tool, or action…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-ink placeholder:text-ink-muted focus:outline-none"
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear command search"
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 cursor-pointer shrink-0"
            >
              <X size={15} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => closePalette({ viaNavigation: false })}
            aria-label="Close command palette"
            className="px-2 py-1 rounded-md border border-border bg-sunken font-mono text-[11px] text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer shrink-0"
          >
            Esc
          </button>
        </div>

        <span className="sr-only" aria-live="polite">
          {visibleCommands.length} commands available
        </span>

        {/* Scrollable command list */}
        <div
          id={listboxId}
          role="listbox"
          aria-label="Available commands"
          className="overflow-y-auto p-2 space-y-3 min-h-[120px]"
        >
          {loadingRecent ? (
            <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-ink-muted">
              <Loader2
                size={13}
                strokeWidth={1.75}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <span>Loading recent notes and recordings…</span>
            </div>
          ) : recentError ? (
            <p className="px-3 py-1 text-[11px] text-ink-muted">
              Recent notes or recordings could not be loaded — navigation and
              quick actions remain available.
            </p>
          ) : null}

          {groupedCommands.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1">
              <p className="text-sm font-medium text-ink">
                No matching commands
              </p>
              <p className="text-xs text-ink-muted">
                Try searching for a page, action, note title, or recording.
              </p>
            </div>
          ) : (
            groupedCommands.map((group) => (
              <div key={group.title} className="space-y-1">
                <p
                  role="presentation"
                  className="px-3 pt-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted"
                >
                  {group.title}
                </p>

                {group.items.map((cmd) => {
                  const Icon = cmd.icon || Sparkles;
                  const isHighlighted = cmd.flatIndex === safeActiveIndex;

                  return (
                    <button
                      key={cmd.id}
                      id={cmd.id}
                      ref={(node) => {
                        if (node) {
                          itemRefs.current.set(cmd.id, node);
                        } else {
                          itemRefs.current.delete(cmd.id);
                        }
                      }}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(cmd.flatIndex)}
                      onClick={() => runCommand(cmd)}
                      className={[
                        'w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-[background-color,color] duration-100 cursor-pointer',
                        isHighlighted
                          ? 'bg-accent-soft text-ink'
                          : 'text-ink-secondary hover:bg-sunken/70 hover:text-ink',
                      ].join(' ')}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className={[
                            'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0',
                            isHighlighted
                              ? 'bg-surface border-accent/35 text-accent'
                              : 'bg-sunken border-border text-ink-secondary',
                          ].join(' ')}
                        >
                          <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                        </span>
                        <span className="text-sm font-medium text-ink truncate">
                          {cmd.label}
                        </span>
                        {cmd.badge ? (
                          <Badge variant="neutral" className="shrink-0">
                            {cmd.badge}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {cmd.meta ? (
                          <span className="hidden sm:inline font-mono text-[11px] text-ink-muted whitespace-nowrap">
                            {cmd.meta}
                          </span>
                        ) : null}
                        {isHighlighted ? (
                          <CornerDownLeft
                            size={13}
                            strokeWidth={1.75}
                            className="text-accent"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer keyboard guide */}
        <div className="hidden sm:flex items-center justify-between gap-3 border-t border-border bg-sunken/60 px-4 py-2 text-[11px] text-ink-muted shrink-0">
          <div className="flex items-center gap-3 font-mono">
            <span>↑↓ Navigate</span>
            <span>Enter Run</span>
            <span>Esc Close</span>
          </div>
          <span className="font-mono">? Shortcuts</span>
        </div>
      </div>
    </div>
  );
}
