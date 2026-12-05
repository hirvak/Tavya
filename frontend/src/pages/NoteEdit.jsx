import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, FileQuestion, RefreshCw } from 'lucide-react';
import { fetchNoteById, updateNote } from '../api/notes';
import NoteForm from '../components/notes/NoteForm';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';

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

  const loadNote = useCallback(
    async (signal) => {
      setLoading(true);
      setNotFound(false);
      setLoadError('');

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

  const handleSave = async ({ title, content }) => {
    if (!note) return;
    setFormError('');

    const updates = {};
    if (title !== note.title) {
      updates.title = title;
    }
    if (content !== (note.content ?? '')) {
      updates.content = content;
    }

    if (Object.keys(updates).length === 0) {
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
      await updateNote(note.id, updates);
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

  if (loading) {
    return (
      <div className="max-w-[720px] mx-auto space-y-6" aria-busy="true" aria-label="Loading note editor">
        <Skeleton className="h-6 w-36" />
        <div className="bg-surface border border-border rounded-xl p-6 sm:p-8 space-y-5">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="max-w-[720px] mx-auto py-8">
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
      <div className="max-w-[720px] mx-auto space-y-6">
        <Link
          to="/notes"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to My Notes</span>
        </Link>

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
    <div className="max-w-[720px] mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={`/notes/${note.id}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to note</span>
        </Link>
      </div>

      <NoteForm
        initialTitle={note.title || ''}
        initialContent={note.content || ''}
        submitLabel="Save Note"
        isSubmitting={isSubmitting}
        formError={formError}
        onSubmit={handleSave}
        onCancel={() => navigate(`/notes/${note.id}`)}
      />
    </div>
  );
}
