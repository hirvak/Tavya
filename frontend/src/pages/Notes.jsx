import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Star,
  Tag as TagIcon,
} from 'lucide-react';
import { deleteNote, fetchNotes, updateNote } from '../api/notes';
import { fetchTags } from '../api/tags';
import DeleteNoteModal from '../components/notes/DeleteNoteModal';
import ManageTagsModal from '../components/notes/ManageTagsModal';
import NoteCard from '../components/notes/NoteCard';
import NoteToolbar from '../components/notes/NoteToolbar';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { SkeletonCard } from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useDebounce } from '../hooks/useDebounce';

export default function Notes() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const showFavouritesOnly = searchParams.get('favourite') === 'true';
  const urlQuery = searchParams.get('q') || '';
  const rawTagParam = searchParams.get('tag');
  const selectedTagId =
    rawTagParam !== null &&
    Number.isInteger(Number(rawTagParam)) &&
    Number(rawTagParam) > 0
      ? Number(rawTagParam)
      : null;

  const [searchInput, setSearchInput] = useState(urlQuery);
  const debouncedSearch = useDebounce(searchInput, 300);

  const prevUrlQueryRef = useRef(urlQuery);
  const prevDebouncedRef = useRef(debouncedSearch.trim());

  const [viewMode, setViewMode] = useState('grid');
  const [notes, setNotes] = useState([]);
  const [tags, setTags] = useState([]);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [togglingIds, setTogglingIds] = useState({});
  const [noteToDelete, setNoteToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sync local search input only when URL query changes externally (e.g., Topbar)
  useEffect(() => {
    if (urlQuery !== prevUrlQueryRef.current) {
      prevUrlQueryRef.current = urlQuery;
      setSearchInput(urlQuery);
    }
  }, [urlQuery]);

  // Keep URL query param `q` synced when debounced search changes
  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed === prevDebouncedRef.current) return;
    prevDebouncedRef.current = trimmed;

    const currentUrlQ = searchParams.get('q') || '';
    if (trimmed === currentUrlQ) return;

    prevUrlQueryRef.current = trimmed;
    const next = new URLSearchParams(searchParams);
    if (trimmed) {
      next.set('q', trimmed);
    } else {
      next.delete('q');
    }
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, searchParams, setSearchParams]);

  const loadNotes = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');

      try {
        const data = await fetchNotes({
          q: debouncedSearch,
          favourite: showFavouritesOnly ? true : undefined,
          signal,
        });
        if (!signal?.aborted) {
          setNotes(data);
        }
      } catch (err) {
        if (signal?.aborted) return;
        if (err.response?.status === 401) return;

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
    },
    [debouncedSearch, showFavouritesOnly]
  );

  const loadTags = useCallback(async (signal) => {
    try {
      const list = await fetchTags({ signal });
      if (!signal?.aborted) {
        setTags(list);
      }
    } catch {
      // Tag bar stays cleanly hidden/unchanged on silent fetch failure; ManageTagsModal surfaces retry
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadNotes(controller.signal);
    return () => controller.abort();
  }, [loadNotes]);

  useEffect(() => {
    const controller = new AbortController();
    loadTags(controller.signal);
    return () => controller.abort();
  }, [loadTags]);

  const handleFilterChange = (favouritesOnly) => {
    const next = new URLSearchParams(searchParams);
    if (favouritesOnly) {
      next.set('favourite', 'true');
    } else {
      next.delete('favourite');
    }
    setSearchParams(next);
  };

  const handleTagFilterChange = (nextTagId) => {
    const next = new URLSearchParams(searchParams);
    if (nextTagId !== null) {
      next.set('tag', String(nextTagId));
    } else {
      next.delete('tag');
    }
    setSearchParams(next);
  };

  const handleTagsChanged = (nextTags, changeInfo) => {
    setTags(nextTags);

    if (
      changeInfo?.type === 'delete' &&
      selectedTagId === changeInfo.tag?.id
    ) {
      const next = new URLSearchParams(searchParams);
      next.delete('tag');
      setSearchParams(next, { replace: true });
    }

    if (changeInfo?.type === 'rename' || changeInfo?.type === 'delete') {
      loadNotes();
    }
  };

  const handleClearSearch = () => {
    setSearchInput('');
  };

  const handleToggleFavourite = async (note) => {
    if (!note || togglingIds[note.id]) return;

    setTogglingIds((prev) => ({ ...prev, [note.id]: true }));
    try {
      const updated = await updateNote(note.id, {
        is_favourite: !note.is_favourite,
      });

      setNotes((prev) => {
        if (showFavouritesOnly && !updated.is_favourite) {
          return prev.filter((item) => item.id !== note.id);
        }
        return prev.map((item) => (item.id === note.id ? updated : item));
      });
    } catch (err) {
      if (err.response?.status === 401) return;
      showToast({
        title: "Couldn't update favourite",
        message: 'Your note was left unchanged. Please try again.',
        variant: 'error',
      });
    } finally {
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[note.id];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!noteToDelete || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteNote(noteToDelete.id);
      setNotes((prev) => prev.filter((item) => item.id !== noteToDelete.id));
      showToast({
        title: 'Note deleted',
        message: `'${noteToDelete.title?.trim() || 'Untitled note'}' was permanently removed.`,
        variant: 'success',
      });
      setNoteToDelete(null);
    } catch (err) {
      if (err.response?.status === 401) return;
      showToast({
        title: 'Could not delete note',
        message: !err.response
          ? "Can't reach the server, try again."
          : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const trimmedSearch = debouncedSearch.trim();
  const visibleNotes = useMemo(() => {
    if (selectedTagId === null) return notes;
    return notes.filter((note) =>
      Array.isArray(note?.tags) && note.tags.some((t) => t.id === selectedTagId)
    );
  }, [notes, selectedTagId]);

  const selectedTag = useMemo(
    () => tags.find((tag) => tag.id === selectedTagId) || null,
    [tags, selectedTagId]
  );

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-surface border border-border px-5 py-5 sm:px-7 sm:py-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Notebook
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink tracking-tight leading-tight">
              {showFavouritesOnly ? 'Favourites' : 'My Notes'}
            </h1>
            {!loading && !error ? (
              <Badge variant="sage">
                {visibleNotes.length} {visibleNotes.length === 1 ? 'note' : 'notes'}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-ink-secondary">
            {showFavouritesOnly
              ? 'Your starred notes kept close at hand.'
              : 'Search, tag, filter, and organize your written notes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            leftIcon={TagIcon}
            onClick={() => setManageTagsOpen(true)}
          >
            Manage Tags
          </Button>
          <Link to="/notes/new">
            <Button variant="primary" leftIcon={Plus}>
              Create New Note
            </Button>
          </Link>
        </div>
      </header>

      <NoteToolbar
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onClearSearch={handleClearSearch}
        showFavouritesOnly={showFavouritesOnly}
        onFilterChange={handleFilterChange}
        tags={tags}
        selectedTagId={selectedTagId}
        onTagFilterChange={handleTagFilterChange}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {loading ? (
        <div
          aria-busy="true"
          aria-label="Loading notes"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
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
                Could not load notes
              </h2>
              <p className="text-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            leftIcon={RefreshCw}
            onClick={() => loadNotes()}
          >
            Retry
          </Button>
        </div>
      ) : visibleNotes.length === 0 ? (
        trimmedSearch ? (
          <EmptyState
            icon={Search}
            title={`No notes match '${trimmedSearch}'`}
            description="Try a different keyword or clear the search filter."
            action={
              <Button variant="secondary" onClick={handleClearSearch}>
                Clear search
              </Button>
            }
          />
        ) : selectedTagId !== null ? (
          <EmptyState
            icon={TagIcon}
            title={`No notes tagged '${selectedTag?.name || 'selected tag'}'`}
            description="Assign this tag to a note or clear the tag filter."
            action={
              <Button
                variant="secondary"
                onClick={() => handleTagFilterChange(null)}
              >
                Clear tag filter
              </Button>
            }
          />
        ) : showFavouritesOnly ? (
          <EmptyState
            icon={Star}
            title="No favourite notes yet"
            description="Star a note to keep it close."
            action={
              <Button variant="secondary" onClick={() => handleFilterChange(false)}>
                View all notes
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={FileText}
            title="Nothing written yet"
            description="Nothing written yet. Start with a thought."
            action={
              <Link to="/notes/new">
                <Button variant="primary" leftIcon={Plus}>
                  Create New Note
                </Button>
              </Link>
            }
          />
        )
      ) : (
        <div
          className={
            viewMode === 'list'
              ? 'space-y-3'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
          }
        >
          {visibleNotes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              viewMode={viewMode}
              isTogglingFavourite={Boolean(togglingIds[note.id])}
              onToggleFavourite={handleToggleFavourite}
              onRequestDelete={setNoteToDelete}
            />
          ))}
        </div>
      )}

      <DeleteNoteModal
        isOpen={Boolean(noteToDelete)}
        noteTitle={noteToDelete?.title}
        isDeleting={isDeleting}
        onCancel={() => setNoteToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      <ManageTagsModal
        isOpen={manageTagsOpen}
        onClose={() => setManageTagsOpen(false)}
        onTagsChanged={handleTagsChanged}
      />
    </div>
  );
}
