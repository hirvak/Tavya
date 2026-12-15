import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  AudioLines,
  Check,
  CheckSquare,
  FileQuestion,
  Pencil,
  RefreshCw,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { deleteNote, fetchNoteById, updateNote, updateNoteTags } from '../api/notes';
import { extractTagApiError } from '../api/tags';
import AiStructuredNoteView from '../components/ai/AiStructuredNoteView';
import DeleteNoteModal from '../components/notes/DeleteNoteModal';
import FavouriteButton from '../components/notes/FavouriteButton';
import ManageTagsModal from '../components/notes/ManageTagsModal';
import NoteTagsSelector from '../components/notes/NoteTagsSelector';
import TagBadgeList from '../components/notes/TagBadgeList';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useTagsCatalog } from '../hooks/useTagsCatalog';
import {
  getNoteContentTypeLabel,
  isValidStructuredNote,
  stripMarkdownForSpeech,
} from '../lib/aiFormatting';
import { formatDetailedDate } from '../lib/formatDate';

export default function NoteDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const [isTogglingFavourite, setIsTogglingFavourite] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isEditingTags, setIsEditingTags] = useState(false);
  const [draftTagIds, setDraftTagIds] = useState([]);
  const [isSavingTags, setIsSavingTags] = useState(false);
  const [tagSaveError, setTagSaveError] = useState('');
  const [manageTagsOpen, setManageTagsOpen] = useState(false);

  const {
    tags: availableTags,
    loading: tagsLoading,
    error: tagsError,
    reload: reloadTags,
    addCreatedTag,
    replaceTags,
  } = useTagsCatalog({ enabled: isEditingTags });

  const loadNote = useCallback(
    async (signal) => {
      setLoading(true);
      setNotFound(false);
      setError('');

      try {
        const data = await fetchNoteById(id, { signal });
        if (!signal?.aborted) {
          setNote(data);
        }
      } catch (err) {
        if (signal?.aborted) return;
        const status = err.response?.status;
        if (status === 401) return;

        if (status === 404 || status === 422) {
          setNotFound(true);
        } else if (!err.response) {
          setError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setError(
            typeof detail === 'string'
              ? detail
              : 'Unable to load this note right now.'
          );
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadNote(controller.signal);
    return () => controller.abort();
  }, [loadNote]);

  const handleToggleFavourite = async () => {
    if (!note || isTogglingFavourite) return;

    setIsTogglingFavourite(true);
    try {
      const updated = await updateNote(note.id, {
        is_favourite: !note.is_favourite,
      });
      setNote(updated);
    } catch (err) {
      if (err.response?.status === 401) return;
      showToast({
        title: "Couldn't update favourite",
        message: 'Your note was left unchanged. Please try again.',
        variant: 'error',
      });
    } finally {
      setIsTogglingFavourite(false);
    }
  };

  const openTagEditor = () => {
    setDraftTagIds(
      Array.isArray(note?.tags) ? note.tags.map((t) => t.id) : []
    );
    setTagSaveError('');
    setIsEditingTags(true);
  };

  const handleToggleDraftTag = (tagId) => {
    setDraftTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((item) => item !== tagId)
        : [...prev, tagId]
    );
  };

  const handleSaveNoteTags = async () => {
    if (!note || isSavingTags) return;
    setTagSaveError('');
    setIsSavingTags(true);
    try {
      await updateNoteTags(note.id, draftTagIds);
      const refreshed = await fetchNoteById(note.id);
      setNote(refreshed);
      setIsEditingTags(false);
      showToast({
        title: 'Tags updated',
        message: 'Assigned tags were saved to this note.',
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      setTagSaveError(
        extractTagApiError(err, 'Unable to update note tags right now.')
      );
    } finally {
      setIsSavingTags(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!note || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteNote(note.id);
      showToast({
        title: 'Note deleted',
        message: `'${note.title?.trim() || 'Untitled note'}' was permanently removed.`,
        variant: 'success',
      });
      navigate('/notes', { replace: true });
    } catch (err) {
      if (err.response?.status === 401) return;
      showToast({
        title: 'Could not delete note',
        message: !err.response
          ? "Can't reach the server, try again."
          : 'Please try again.',
        variant: 'error',
      });
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[780px] mx-auto space-y-6" aria-busy="true" aria-label="Loading note">
        <Skeleton className="h-6 w-36" />
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-10 space-y-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-4 w-48" />
          <div className="pt-4 space-y-2.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-[780px] mx-auto py-8">
        <EmptyState
          icon={FileQuestion}
          title="Note not found"
          description="This note doesn't exist or you don't have access to it."
          action={
            <Link to="/notes">
              <Button variant="primary" leftIcon={ArrowLeft}>
                Back to My Notes
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-[780px] mx-auto space-y-6">
        <Link
          to="/notes"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to My Notes</span>
        </Link>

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
                Could not load note
              </h2>
              <p className="text-sm text-ink-secondary">{error}</p>
            </div>
          </div>
          <Button variant="secondary" leftIcon={RefreshCw} onClick={() => loadNote()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const title = note?.title?.trim() || 'Untitled note';
  const isStructured = isValidStructuredNote(note);
  const hasContent =
    (typeof note?.content === 'string' && note.content.trim().length > 0) ||
    isStructured;

  return (
    <div className="max-w-[780px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/notes"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to My Notes</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <FavouriteButton
            isFavourite={Boolean(note?.is_favourite)}
            loading={isTogglingFavourite}
            onToggle={handleToggleFavourite}
            className="border border-border bg-surface"
          />
          {hasContent ? (
            <>
              <Button
                variant="secondary"
                leftIcon={CheckSquare}
                onClick={() =>
                  navigate('/ai-workspace?tool=action_items', {
                    state: {
                      prefillTool: 'action_items',
                      prefillSourceType: 'note',
                      prefillSourceId: note.id,
                    },
                  })
                }
              >
                Action Items
              </Button>
              <Button
                variant="secondary"
                leftIcon={Volume2}
                onClick={() =>
                  navigate('/text-to-speech', {
                    state: {
                      prefillText: stripMarkdownForSpeech(note.content),
                      prefillTitle: note.title,
                    },
                  })
                }
              >
                Convert to Speech
              </Button>
            </>
          ) : null}
          <Link to={`/notes/${note.id}/edit`}>
            <Button variant="secondary" leftIcon={Pencil}>
              Edit
            </Button>
          </Link>
          <Button
            variant="danger"
            leftIcon={Trash2}
            onClick={() => setDeleteModalOpen(true)}
          >
            Delete
          </Button>
        </div>
      </div>

      <article className="bg-surface border border-border rounded-2xl p-6 sm:p-10 shadow-[var(--shadow-card)] space-y-6">
        <header className="space-y-3 border-b border-border pb-5">
          <h1 className="font-serif text-[28px] sm:text-[36px] font-semibold text-ink tracking-tight leading-tight break-words">
            {title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-muted">
            {isStructured ? (
              <Badge variant="accent">
                <Sparkles size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>{getNoteContentTypeLabel(note.content_type)}</span>
              </Badge>
            ) : null}
            <span className="font-mono text-[11px]">
              Created {formatDetailedDate(note?.created_at)}
            </span>
            {note?.updated_at ? (
              <span className="font-mono text-[11px]">
                Updated {formatDetailedDate(note.updated_at)}
              </span>
            ) : null}
            {note?.recording_id ? (
              <Link
                to={`/recordings/${note.recording_id}`}
                className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover transition-[color] duration-150"
              >
                <AudioLines size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>Source recording</span>
              </Link>
            ) : null}
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-2">
            <TagBadgeList tags={note?.tags} />
            {!isEditingTags ? (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={TagIcon}
                onClick={openTagEditor}
              >
                {note?.tags?.length ? 'Edit tags' : 'Add tags'}
              </Button>
            ) : null}
          </div>

          {isEditingTags ? (
            <div className="mt-3 p-4 rounded-2xl bg-sunken/60 border border-border space-y-4">
              <NoteTagsSelector
                tags={availableTags}
                selectedTagIds={draftTagIds}
                loading={tagsLoading}
                error={tagsError}
                disabled={isSavingTags}
                onToggleTag={handleToggleDraftTag}
                onTagCreated={(created) => {
                  addCreatedTag(created);
                  setDraftTagIds((prev) =>
                    prev.includes(created.id) ? prev : [...prev, created.id]
                  );
                }}
                onRetryLoad={() => reloadTags()}
                onOpenManageTags={() => setManageTagsOpen(true)}
              />

              {tagSaveError ? (
                <p role="alert" className="text-xs text-danger">
                  {tagSaveError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={X}
                  disabled={isSavingTags}
                  onClick={() => setIsEditingTags(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={Check}
                  loading={isSavingTags}
                  onClick={handleSaveNoteTags}
                >
                  Save Tags
                </Button>
              </div>
            </div>
          ) : null}
        </header>

        {hasContent ? (
          <AiStructuredNoteView note={note} />
        ) : (
          <p className="text-sm text-ink-muted italic">
            This note has no body text yet.
          </p>
        )}
      </article>

      <DeleteNoteModal
        isOpen={deleteModalOpen}
        noteTitle={note?.title}
        isDeleting={isDeleting}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />

      <ManageTagsModal
        isOpen={manageTagsOpen}
        onClose={() => setManageTagsOpen(false)}
        onTagsChanged={(nextTags, changeInfo) => {
          replaceTags(nextTags);
          if (changeInfo?.type === 'delete' && changeInfo.tag?.id) {
            setDraftTagIds((prev) =>
              prev.filter((id) => id !== changeInfo.tag.id)
            );
          }
          if (changeInfo?.type === 'rename' || changeInfo?.type === 'delete') {
            loadNote();
          }
        }}
      />
    </div>
  );
}
