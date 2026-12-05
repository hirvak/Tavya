import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { createNoteFromTranscript } from '../../api/transcriptions';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

function extractApiError(err, fallback) {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg;
  }
  return fallback;
}

export default function SaveTranscriptNoteModal({
  isOpen,
  mode = 'full',
  recordingId,
  recordingTitle = '',
  segmentIds = [],
  onClose,
  onSuccess,
}) {
  const defaultTitle =
    mode === 'selected'
      ? `Highlights from ${recordingTitle || 'Recording'}`.slice(0, 255)
      : `Notes from ${recordingTitle || 'Recording'}`.slice(0, 255);

  const [title, setTitle] = useState(defaultTitle);
  const [titleError, setTitleError] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setTitle(defaultTitle);
      setTitleError('');
      setFormError('');
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }, [isOpen, defaultTitle]);

  const validateTitle = (value) => {
    const trimmed = value.trim();
    if (!trimmed) return 'Note title is required.';
    if (trimmed.length > 255) return 'Title must be 255 characters or less.';
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSavingRef.current) return;

    const nextTitleError = validateTitle(title);
    setTitleError(nextTitleError);
    setFormError('');
    if (nextTitleError) return;

    if (mode === 'selected' && segmentIds.length === 0) {
      setFormError('Select at least one transcript segment.');
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const createdNote = await createNoteFromTranscript(recordingId, {
        mode,
        title: title.trim(),
        segmentIds: mode === 'selected' ? segmentIds : undefined,
      });
      onSuccess?.(createdNote, mode);
    } catch (err) {
      if (err?.response?.status === 401) return;
      setFormError(
        extractApiError(err, 'Unable to save note from transcript.')
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? undefined : onClose}
      title={
        mode === 'selected'
          ? 'Save Selected Segments as Note'
          : 'Save Full Transcript as Note'
      }
      description="Create an editable note in My Notes from this transcript."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={mode === 'selected' ? 'accent' : 'neutral'}>
            {mode === 'selected'
              ? `${segmentIds.length} ${
                  segmentIds.length === 1 ? 'segment' : 'segments'
                } selected`
              : 'Full transcript'}
          </Badge>
        </div>

        <Input
          label="Note title"
          value={title}
          maxLength={255}
          onChange={(e) => {
            setTitle(e.target.value);
            if (titleError) setTitleError(validateTitle(e.target.value));
            if (formError) setFormError('');
          }}
          onBlur={(e) => setTitleError(validateTitle(e.target.value))}
          error={titleError}
          disabled={isSaving}
          autoFocus
        />

        {formError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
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

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSaving}>
            Save Note
          </Button>
        </div>
      </form>
    </Modal>
  );
}
