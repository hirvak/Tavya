import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { createNote, updateNoteTags } from '../api/notes';
import ManageTagsModal from '../components/notes/ManageTagsModal';
import NoteForm from '../components/notes/NoteForm';
import NoteTagsSelector from '../components/notes/NoteTagsSelector';
import { useToast } from '../components/ui/Toast';
import { useTagsCatalog } from '../hooks/useTagsCatalog';

export default function NoteCreate() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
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

  const handleToggleTag = (tagId) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((item) => item !== tagId)
        : [...prev, tagId]
    );
  };

  const handleCreate = async ({ title, content }) => {
    setFormError('');
    setIsSubmitting(true);

    try {
      const created = await createNote({ title, content });

      if (selectedTagIds.length > 0) {
        try {
          await updateNoteTags(created.id, selectedTagIds);
        } catch {
          showToast({
            title: 'Note saved, tags pending',
            message: 'Your note was created, but tags could not be assigned yet.',
            variant: 'info',
          });
          navigate(`/notes/${created.id}`, { replace: true });
          return;
        }
      }

      showToast({
        title: 'Note saved',
        message: `'${created.title}' was created.`,
        variant: 'success',
      });
      navigate(`/notes/${created.id}`, { replace: true });
    } catch (error) {
      if (error.response?.status === 401) return;

      if (!error.response) {
        setFormError("Can't reach the server, try again.");
      } else {
        const detail = error.response.data?.detail;
        setFormError(
          typeof detail === 'string'
            ? detail
            : 'Unable to save note right now. Please try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-[780px] mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/notes"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to My Notes</span>
        </Link>
      </div>

      <section className="bg-surface border border-border rounded-[16px] p-5 sm:p-6 shadow-[var(--shadow-card)]">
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

      <NoteForm
        submitLabel="Save Note"
        isSubmitting={isSubmitting}
        formError={formError}
        onSubmit={handleCreate}
        onCancel={() => navigate('/notes')}
      />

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
