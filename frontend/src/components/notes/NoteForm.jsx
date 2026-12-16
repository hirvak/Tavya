import { useEffect, useState } from 'react';
import { AlertCircle, Save } from 'lucide-react';
import Button from '../ui/Button';

export default function NoteForm({
  initialTitle = '',
  initialContent = '',
  submitLabel = 'Save Note',
  isSubmitting = false,
  formError = '',
  onSubmit,
  onCancel,
}) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [titleError, setTitleError] = useState('');

  useEffect(() => {
    setTitle(initialTitle);
    setContent(initialContent);
    setTitleError('');
  }, [initialTitle, initialContent]);

  const validateTitle = (value) => {
    const trimmed = value.trim();
    if (!trimmed) return 'Title is required';
    if (trimmed.length > 255) return 'Title must be 255 characters or less';
    return '';
  };

  const triggerSubmit = () => {
    const nextError = validateTitle(title);
    setTitleError(nextError);
    if (nextError) return;

    onSubmit?.({
      title: title.trim(),
      content,
    });
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    triggerSubmit();
  };

  const handleKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!isSubmitting) {
        triggerSubmit();
      }
    }
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      noValidate
      className="bg-surface border border-border rounded-[16px] p-6 sm:p-8 shadow-[var(--shadow-card)] space-y-6"
    >
      <div className="space-y-2">
        <label htmlFor="note-title-input" className="sr-only">
          Note title
        </label>
        <input
          id="note-title-input"
          name="title"
          type="text"
          maxLength={255}
          placeholder="Untitled note..."
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (titleError) setTitleError(validateTitle(e.target.value));
          }}
          onBlur={(e) => setTitleError(validateTitle(e.target.value))}
          disabled={isSubmitting}
          aria-invalid={Boolean(titleError)}
          aria-describedby={titleError ? 'note-title-error' : undefined}
          className={[
            'w-full bg-transparent type-page-title text-ink',
            'placeholder:text-ink-muted border-b pb-3 rounded-sm',
            'transition-[border-color] duration-150 ease-in-out',
            titleError
              ? 'border-danger focus:border-danger'
              : 'border-border focus:border-accent',
          ].join(' ')}
        />
        {titleError ? (
          <p
            id="note-title-error"
            role="alert"
            className="inline-flex items-center gap-1.5 type-caption text-danger-ink"
          >
            <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{titleError}</span>
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <label htmlFor="note-content-input" className="sr-only">
          Note content
        </label>
        <textarea
          id="note-content-input"
          name="content"
          rows={12}
          placeholder="Start writing your thoughts..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          disabled={isSubmitting}
          className="w-full min-h-[320px] bg-transparent type-body text-ink placeholder:text-ink-muted resize-y rounded-lg p-2 -mx-2 border border-transparent focus:border-border transition-[border-color] duration-150 ease-in-out"
        />
      </div>

      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 type-caption text-danger-ink"
        >
          <AlertCircle size={16} strokeWidth={1.75} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="pt-4 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
        <p className="type-caption tabular-nums">
          {wordCount} {wordCount === 1 ? 'word' : 'words'} ·{' '}
          <kbd className="type-mono text-ink-secondary">Ctrl+S</kbd> to save
        </p>

        <div className="flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            onClick={onCancel}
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
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
