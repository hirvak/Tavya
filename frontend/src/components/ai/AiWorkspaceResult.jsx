import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  Check,
  Copy,
  Eye,
  EyeOff,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  hasUsableWorkspaceResult,
  WORKSPACE_TOOL_OPTIONS,
} from '../../api/aiWorkspace';
import { createNote } from '../../api/notes';
import {
  copyTextToClipboard,
  formatWorkspaceResultForCopy,
  formatWorkspaceResultForNote,
  getAiLanguageLabel,
} from '../../lib/aiFormatting';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Input from '../ui/Input';
import { useToast } from '../ui/Toast';
import AiFlashcardsInteractive from './AiFlashcardsInteractive';
import AiQuestionsInteractive from './AiQuestionsInteractive';
import AiSummaryDisplay from './AiSummaryDisplay';
import FormattedAiText from './FormattedAiText';

const TOOL_LABELS = Object.fromEntries(
  WORKSPACE_TOOL_OPTIONS.map((item) => [item.value, item.label])
);

const NOTE_TYPE_LABELS = {
  detailed: 'Detailed Notes',
  meeting: 'Meeting Notes',
  study: 'Study Notes',
};

const TONE_LABELS = {
  professional: 'Professional',
  friendly: 'Friendly',
  formal: 'Formal',
  concise: 'Concise',
};

const QUESTION_TYPE_LABELS = {
  mixed: 'Mixed',
  mcq: 'MCQ',
  short_answer: 'Short Answer',
  true_false: 'True / False',
};

const DIFFICULTY_LABELS = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

function extractSaveError(err) {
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
  return 'Unable to save note right now. Please try again.';
}

export default function AiWorkspaceResult({ output, onRetry }) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [showOriginalRewrite, setShowOriginalRewrite] = useState(false);

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveTitleError, setSaveTitleError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedNote, setSavedNote] = useState(null);

  useEffect(() => {
    setCopied(false);
    setShowOriginalRewrite(false);
    setSaveOpen(false);
    setSaveError('');
    setSaveTitleError('');
    setSavedNote(null);

    const { defaultTitle } = formatWorkspaceResultForNote(output);
    setSaveTitle(defaultTitle);
  }, [output]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!output) return null;

  if (!hasUsableWorkspaceResult(output)) {
    return (
      <section aria-label="AI Workspace result" className="animate-studio-fade">
        <EmptyState
          icon={Sparkles}
          title="No content returned"
          description="The AI service returned an empty result for this request. Adjust your input or options and try again."
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try Again
              </Button>
            ) : null
          }
        />
      </section>
    );
  }

  const { tool, result, language } = output;
  const {
    defaultTitle,
    content: noteContent,
    content_type: noteContentType,
    structured_content: noteStructuredContent,
  } = formatWorkspaceResultForNote(output);
  const canSaveToNotes = Boolean(noteContent && noteContent.trim());

  const handleCopy = async () => {
    const textToCopy = formatWorkspaceResultForCopy(output);
    const ok = await copyTextToClipboard(textToCopy);
    if (ok) {
      setCopied(true);
      showToast({
        title: 'Copied to clipboard',
        message: 'Generated output is ready to paste.',
        variant: 'success',
      });
    } else {
      showToast({
        title: 'Copy failed',
        message: 'Clipboard access was blocked by the browser.',
        variant: 'error',
      });
    }
  };

  const handleOpenSaveForm = () => {
    setSaveTitle(defaultTitle);
    setSaveTitleError('');
    setSaveError('');
    setSaveOpen(true);
  };

  const handleConfirmSave = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    const trimmedTitle = saveTitle.trim();
    if (!trimmedTitle) {
      setSaveTitleError('Note title is required');
      return;
    }
    if (trimmedTitle.length > 255) {
      setSaveTitleError('Note title must be 255 characters or less');
      return;
    }

    setIsSaving(true);
    setSaveError('');
    setSaveTitleError('');

    try {
      const created = await createNote({
        title: trimmedTitle,
        content: noteContent,
        content_type: noteContentType,
        structured_content: noteStructuredContent,
      });
      setSavedNote(created);
      setSaveOpen(false);
      showToast({
        title: 'Saved to My Notes',
        message: `'${created.title}' was created in My Notes.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = extractSaveError(err);
      setSaveError(message);
      showToast({
        title: 'Could not save note',
        message,
        variant: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="AI Workspace result"
      className="bg-surface border border-border rounded-2xl p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-5 animate-studio-fade"
    >
      {/* Header & Shared Action Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">{TOOL_LABELS[tool] || tool}</Badge>
          <Badge variant="neutral">{getAiLanguageLabel(language)}</Badge>

          {tool === 'notes' && result.note_type ? (
            <Badge variant="neutral">
              {NOTE_TYPE_LABELS[result.note_type] || result.note_type}
            </Badge>
          ) : null}

          {tool === 'rewrite' && result.tone ? (
            <Badge variant="neutral">
              Tone: {TONE_LABELS[result.tone] || result.tone}
            </Badge>
          ) : null}

          {tool === 'translation' ? (
            <Badge variant="neutral">
              {result.source_language
                ? `${getAiLanguageLabel(result.source_language)} → ${getAiLanguageLabel(
                    result.target_language
                  )}`
                : `Auto → ${getAiLanguageLabel(result.target_language)}`}
            </Badge>
          ) : null}

          {tool === 'questions' ? (
            <>
              <Badge variant="neutral">
                {QUESTION_TYPE_LABELS[result.question_type] || result.question_type}
              </Badge>
              <Badge variant="neutral">
                {DIFFICULTY_LABELS[result.difficulty] || result.difficulty}
              </Badge>
              <Badge variant="neutral">
                {result.questions.length}{' '}
                {result.questions.length === 1 ? 'question' : 'questions'}
              </Badge>
            </>
          ) : null}

          {tool === 'flashcards' ? (
            <Badge variant="neutral">
              {result.flashcards.length}{' '}
              {result.flashcards.length === 1 ? 'card' : 'cards'}
            </Badge>
          ) : null}

          {savedNote ? (
            <Badge variant="sage">
              <BookmarkCheck size={12} strokeWidth={1.75} aria-hidden="true" />
              <span>Saved to My Notes</span>
            </Badge>
          ) : (
            <Badge variant="warning">Unsaved output</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={copied ? Check : Copy}
            onClick={handleCopy}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>

          {canSaveToNotes && !savedNote ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={Save}
              onClick={handleOpenSaveForm}
              disabled={saveOpen || isSaving}
            >
              Save to My Notes
            </Button>
          ) : null}

          {savedNote ? (
            <Link
              to={`/notes/${savedNote.id}`}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-surface hover:bg-sunken text-xs font-medium text-accent transition-[color,background-color] duration-150"
            >
              <span>Open Note</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Inline Save-to-Notes confirmation form */}
      {saveOpen ? (
        <form
          onSubmit={handleConfirmSave}
          noValidate
          className="rounded-2xl border border-border bg-sunken/70 p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <Input
              label="Note title"
              value={saveTitle}
              maxLength={255}
              onChange={(e) => {
                setSaveTitle(e.target.value);
                if (saveTitleError) setSaveTitleError('');
                if (saveError) setSaveError('');
              }}
              error={saveTitleError}
              disabled={isSaving}
              className="flex-1"
              autoFocus
            />
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setSaveOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                leftIcon={Save}
                loading={isSaving}
              >
                Save Note
              </Button>
            </div>
          </div>

          {saveError ? (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-danger"
            >
              <AlertCircle
                size={15}
                strokeWidth={1.75}
                className="shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{saveError}</span>
            </div>
          ) : null}
        </form>
      ) : null}

      {/* Tool-Specific Content Views */}
      {tool === 'notes' ? (
        <div className="space-y-4">
          {result.title ? (
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-ink leading-snug break-words">
              {result.title}
            </h2>
          ) : null}
          <div className="rounded-2xl border border-border bg-paper/70 p-4 sm:p-5">
            <FormattedAiText content={result.content} />
          </div>
        </div>
      ) : null}

      {tool === 'summary' ? <AiSummaryDisplay data={result} /> : null}

      {tool === 'rewrite' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Rewritten Text
            </h2>
            {result.original_text ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={showOriginalRewrite ? EyeOff : Eye}
                onClick={() => setShowOriginalRewrite((prev) => !prev)}
              >
                {showOriginalRewrite ? 'Hide Original' : 'Compare Original'}
              </Button>
            ) : null}
          </div>

          <div
            className={
              showOriginalRewrite
                ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
                : 'space-y-3'
            }
          >
            {showOriginalRewrite ? (
              <div className="rounded-xl border border-border bg-sunken/50 p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Original
                </p>
                <p className="text-sm leading-[1.7] text-ink-secondary whitespace-pre-wrap break-words">
                  {result.original_text}
                </p>
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-paper/60 p-4 sm:p-5 space-y-2">
              {showOriginalRewrite ? (
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  Rewritten ({TONE_LABELS[result.tone] || result.tone})
                </p>
              ) : null}
              <p className="text-sm sm:text-base leading-[1.75] text-ink whitespace-pre-wrap break-words">
                {result.rewritten_text}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {tool === 'translation' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="font-semibold uppercase tracking-wider">
              Translated Output
            </span>
            <span>
              {result.source_language
                ? `Detected/Source: ${getAiLanguageLabel(result.source_language)}`
                : 'Source language: Auto-detected'}{' '}
              · Target: {getAiLanguageLabel(result.target_language)}
            </span>
          </div>
          <div className="rounded-2xl border border-sage-border bg-sage-soft/45 p-4 sm:p-5">
            <p className="text-sm sm:text-base leading-[1.75] text-ink whitespace-pre-wrap break-words">
              {result.translated_text}
            </p>
          </div>
        </div>
      ) : null}

      {tool === 'questions' ? <AiQuestionsInteractive data={result} /> : null}

      {tool === 'flashcards' ? <AiFlashcardsInteractive data={result} /> : null}
    </section>
  );
}
