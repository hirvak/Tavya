import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  FileQuestion,
  Info,
  RefreshCw,
  Save,
} from 'lucide-react';
import { fetchNoteById, updateNote, updateNoteTags } from '../api/notes';
import AiStructuredNoteView from '../components/ai/AiStructuredNoteView';
import ManageTagsModal from '../components/notes/ManageTagsModal';
import NoteForm from '../components/notes/NoteForm';
import NoteTagsSelector from '../components/notes/NoteTagsSelector';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { useTagsCatalog } from '../hooks/useTagsCatalog';
import {
  getNoteContentTypeLabel,
  isValidStructuredNote,
} from '../lib/aiFormatting';

export default function NoteEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [metadataTitle, setMetadataTitle] = useState('');
  const [metadataTitleError, setMetadataTitleError] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);

  const {
    tags: availableTags,
    loading: tagsLoading,
    error: tagsError,
    reload: reloadTags,
    addCreatedTag,
    replaceTags,
  } = useTagsCatalog();

  const loadNote = useCallback(
    async (signal) => {
      setLoading(true);
      setNotFound(false);
      setLoadError('');

      try {
        const data = await fetchNoteById(id, { signal });
        if (!signal?.aborted) {
          setNote(data);
          setMetadataTitle(data?.title || '');
          setMetadataTitleError('');
          setSelectedTagIds(
            Array.isArray(data?.tags) ? data.tags.map((t) => t.id) : []
          );
        }
      } catch (err) {
        if (signal?.aborted) return;
        const status = err.response?.status;
        if (status === 401) return;

        if (status === 404 || status === 422) {
          setNotFound(true);
        } else if (!err.response) {
          setLoadError("Can't reach the server, try again.");
        } else {
          const detail = err.response.data?.detail;
          setLoadError(
            typeof detail === 'string'
              ? detail
              : 'Unable to load note for editing.'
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

  const handleToggleTag = (tagId) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((item) => item !== tagId)
        : [...prev, tagId]
    );
  };

  const isStructured = isValidStructuredNote(note);
  const isStructuredBodyEditable =
    isStructured &&
    (note.content_type === 'ai_notes' || note.content_type === 'ai_rewrite');
  const isStructuredReadOnlyBody = isStructured && !isStructuredBodyEditable;

  const editableInitialBody = !note
    ? ''
    : note.content_type === 'ai_notes'
    ? note.structured_content?.content ?? note.content ?? ''
    : note.content_type === 'ai_rewrite'
    ? note.structured_content?.rewritten_text ?? note.content ?? ''
    : note.content ?? '';

  const handleSave = async ({ title, content }) => {
    if (!note) return;
    setFormError('');

    const updates = {};
    if (title !== note.title) {
      updates.title = title;
    }

    if (isStructuredBodyEditable) {
      if (content !== editableInitialBody || title !== note.title) {
        updates.content = content;
        updates.content_type = note.content_type;
        if (note.content_type === 'ai_notes') {
          updates.structured_content = {
            ...note.structured_content,
            title,
            content,
          };
        } else if (note.content_type === 'ai_rewrite') {
          updates.structured_content = {
            ...note.structured_content,
            rewritten_text: content,
          };
        }
      }
    } else if (!isStructured && content !== (note.content ?? '')) {
      updates.content = content;
    }

    const originalTagIds = Array.isArray(note.tags)
      ? [...note.tags.map((t) => t.id)].sort((a, b) => a - b)
      : [];
    const nextTagIds = [...selectedTagIds].sort((a, b) => a - b);
    const tagsChanged =
      originalTagIds.length !== nextTagIds.length ||
      originalTagIds.some((val, idx) => val !== nextTagIds[idx]);

    if (Object.keys(updates).length === 0 && !tagsChanged) {
      showToast({
        title: 'No changes to save',
        message: 'Returning to note view.',
        variant: 'info',
      });
      navigate(`/notes/${note.id}`, { replace: true });
      return;
    }

    setIsSubmitting(true);
    try {
      if (Object.keys(updates).length > 0) {
        await updateNote(note.id, updates);
      }
      if (tagsChanged) {
        await updateNoteTags(note.id, selectedTagIds);
      }
      showToast({
        title: 'Note updated',
        message: 'Your changes have been saved.',
        variant: 'success',
      });
      navigate(`/notes/${note.id}`, { replace: true });
    } catch (error) {
      if (error.response?.status === 401) return;

      if (!error.response) {
        setFormError("Can't reach the server, try again.");
      } else {
        const detail = error.response.data?.detail;
        setFormError(
          typeof detail === 'string'
            ? detail
            : 'Unable to save changes right now. Please try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMetadataSubmit = async (event) => {
    event.preventDefault();
    const trimmed = metadataTitle.trim();
    if (!trimmed) {
      setMetadataTitleError('Title is required');
      return;
    }
    if (trimmed.length > 255) {
      setMetadataTitleError('Title must be 255 characters or less');
      return;
    }
    setMetadataTitleError('');
    await handleSave({ title: trimmed, content: note?.content ?? '' });
  };

  if (loading) {
    return (
      <div className="max-w-[780px] mx-auto space-y-6" aria-busy="true" aria-label="Loading note editor">
        <Skeleton className="h-6 w-36" />
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 space-y-5">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-64 w-full" />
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

  if (loadError) {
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
              <p className="text-sm text-ink-secondary">{loadError}</p>
            </div>
          </div>
          <Button variant="secondary" leftIcon={RefreshCw} onClick={() => loadNote()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[780px] mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={`/notes/${note.id}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to note</span>
        </Link>
      </div>

      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)]">
        <NoteTagsSelector
          tags={availableTags}
          selectedTagIds={selectedTagIds}
          loading={tagsLoading}
          error={tagsError}
          disabled={isSubmitting}
          onToggleTag={handleToggleTag}
          onTagCreated={(created) => {
            addCreatedTag(created);
            setSelectedTagIds((prev) =>
              prev.includes(created.id) ? prev : [...prev, created.id]
            );
          }}
          onRetryLoad={() => reloadTags()}
          onOpenManageTags={() => setManageTagsOpen(true)}
        />
      </section>

      {isStructuredReadOnlyBody ? (
        <form
          onSubmit={handleMetadataSubmit}
          noValidate
          className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-[var(--shadow-card)] space-y-6"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 pb-1">
              <Badge variant="accent">
                {getNoteContentTypeLabel(note.content_type)}
              </Badge>
            </div>
            <label htmlFor="structured-note-title-input" className="sr-only">
              Note title
            </label>
            <input
              id="structured-note-title-input"
              name="title"
              type="text"
              maxLength={255}
              placeholder="Untitled note..."
              value={metadataTitle}
              onChange={(e) => {
                setMetadataTitle(e.target.value);
                if (metadataTitleError) setMetadataTitleError('');
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(metadataTitleError)}
              className={[
                'w-full bg-transparent font-serif text-[28px] sm:text-[36px] font-semibold text-ink leading-tight',
                'placeholder:text-ink-muted border-b pb-3 rounded-sm',
                'transition-[border-color] duration-150 ease-in-out',
                metadataTitleError
                  ? 'border-danger focus:border-danger'
                  : 'border-border focus:border-accent',
              ].join(' ')}
            />
            {metadataTitleError ? (
              <p
                role="alert"
                className="inline-flex items-center gap-1.5 text-xs text-danger"
              >
                <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
                <span>{metadataTitleError}</span>
              </p>
            ) : null}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-elevated px-4 py-3 text-xs text-ink-secondary leading-relaxed">
            <Info
              size={16}
              strokeWidth={1.75}
              className="text-accent shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              This note stores structured{' '}
              <strong className="font-medium text-ink">
                {getNoteContentTypeLabel(note.content_type)}
              </strong>{' '}
              data. Updating the title or tags preserves all structured sections
              and interactive cards below.
            </span>
          </div>

          <div className="rounded-xl border border-border bg-paper/40 p-4 sm:p-5">
            <AiStructuredNoteView note={note} />
          </div>

          {formError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
            >
              <AlertCircle
                size={16}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="pt-4 border-t border-border flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => navigate(`/notes/${note.id}`)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              leftIcon={Save}
              loading={isSubmitting}
            >
              Save Changes
            </Button>
          </div>
        </form>
      ) : (
        <NoteForm
          initialTitle={note.title || ''}
          initialContent={editableInitialBody}
          submitLabel="Save Note"
          isSubmitting={isSubmitting}
          formError={formError}
          onSubmit={handleSave}
          onCancel={() => navigate(`/notes/${note.id}`)}
        />
      )}

      <ManageTagsModal
        isOpen={manageTagsOpen}
        onClose={() => setManageTagsOpen(false)}
        onTagsChanged={(nextTags, changeInfo) => {
          replaceTags(nextTags);
          if (changeInfo?.type === 'delete' && changeInfo.tag?.id) {
            setSelectedTagIds((prev) =>
              prev.filter((tid) => tid !== changeInfo.tag.id)
            );
          }
        }}
      />
    </div>
  );
}
