import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { createNote } from '../api/notes';
import NoteForm from '../components/notes/NoteForm';
import { useToast } from '../components/ui/Toast';

export default function NoteCreate() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const handleCreate = async ({ title, content }) => {
    setFormError('');
    setIsSubmitting(true);

    try {
      const created = await createNote({ title, content });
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
    <div className="max-w-[720px] mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/notes"
          className="inline-flex items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink transition-[color] duration-150 ease-in-out rounded-lg"
        >
          <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to My Notes</span>
        </Link>
      </div>

      <NoteForm
        submitLabel="Save Note"
        isSubmitting={isSubmitting}
        formError={formError}
        onSubmit={handleCreate}
        onCancel={() => navigate('/notes')}
      />
    </div>
  );
}
