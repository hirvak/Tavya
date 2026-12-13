import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Edit3,
  Eye,
  FileText,
  Languages,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { createNote } from '../../api/notes';
import { generateAiNotes } from '../../api/transcriptions';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Input, { Textarea } from '../ui/Input';
import Modal from '../ui/Modal';

const NOTE_TYPE_OPTIONS = [
  {
    value: 'detailed',
    label: 'Detailed Notes',
    description: 'Headings, structured explanations, and key takeaways.',
    icon: FileText,
  },
  {
    value: 'meeting',
    label: 'Meeting Notes',
    description: 'Discussion points, decisions, action items, and pending tasks.',
    icon: ClipboardList,
  },
  {
    value: 'study',
    label: 'Study Notes',
    description: 'Definitions, core concepts, and revision-friendly takeaways.',
    icon: BookOpen,
  },
];

const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English', nativeLabel: 'EN' },
  { value: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { value: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
];

const NOTE_TYPE_LABELS = {
  detailed: 'Detailed Notes',
  meeting: 'Meeting Notes',
  study: 'Study Notes',
};

const LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  gu: 'Gujarati',
};

function resolveDefaultLanguage(transcriptionLanguage) {
  const normalized = String(transcriptionLanguage || '')
    .trim()
    .toLowerCase();
  if (normalized.startsWith('hi')) return 'hi';
  if (normalized.startsWith('gu')) return 'gu';
  return 'en';
}

function isCanceledError(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError';
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    if (err?.code === 'ECONNABORTED') {
      return 'Request timed out while generating AI notes. Please try again.';
    }
    return "Can't reach the server, try again.";
  }

  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg;
  }

  switch (err.response.status) {
    case 404:
      return 'Completed transcription was not found.';
    case 409:
      return 'AI notes can only be generated from a completed transcription with text.';
    case 502:
      return 'Unable to generate AI notes. Please try again.';
    case 503:
      return 'AI note generation service is temporarily unavailable.';
    case 504:
      return 'AI note generation timed out. Please try again.';
    default:
      return fallback;
  }
}

function renderInlineEmphasis(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

function FormattedNotePreview({ content }) {
  const normalized = String(content || '').replace(/\r\n/g, '\n').trim();

  if (!normalized) {
    return (
      <p className="text-sm italic text-ink-muted">
        Generated note content is empty.
      </p>
    );
  }

  const lines = normalized.split('\n');
  const blocks = [];
  let listBuffer = null;

  const flushList = () => {
    if (listBuffer) {
      blocks.push(listBuffer);
      listBuffer = null;
    }
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList();
      return;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
        key: `h-${index}`,
      });
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listBuffer || listBuffer.ordered) {
        flushList();
        listBuffer = { type: 'list', ordered: false, items: [], key: `ul-${index}` };
      }
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (!listBuffer || !listBuffer.ordered) {
        flushList();
        listBuffer = { type: 'list', ordered: true, items: [], key: `ol-${index}` };
      }
      listBuffer.items.push(orderedMatch[1]);
      return;
    }

    flushList();
    blocks.push({
      type: 'paragraph',
      text: rawLine,
      key: `p-${index}`,
    });
  });

  flushList();

  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink">
      {blocks.map((block) => {
        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'font-serif text-lg font-semibold text-ink pt-1'
              : block.level === 2
              ? 'font-serif text-base font-semibold text-ink pt-1'
              : 'text-sm font-semibold text-ink pt-0.5';
          return (
            <h4 key={block.key} className={sizeClass}>
              {renderInlineEmphasis(block.text)}
            </h4>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={block.key}
              className={[
                'space-y-1.5 pl-5 text-ink-secondary',
                block.ordered ? 'list-decimal' : 'list-disc',
              ].join(' ')}
            >
              {block.items.map((item, idx) => (
                <li key={idx} className="leading-relaxed break-words">
                  {renderInlineEmphasis(item)}
                </li>
              ))}
            </ListTag>
          );
        }

        return (
          <p
            key={block.key}
            className="text-ink-secondary whitespace-pre-wrap break-words leading-relaxed"
          >
            {renderInlineEmphasis(block.text)}
          </p>
        );
      })}
    </div>
  );
}

export default function AiNotesModal({
  isOpen,
  recordingId,
  recordingTitle = '',
  transcriptionLanguage = '',
  onClose,
  onSaved,
}) {
  const [step, setStep] = useState('configure'); // 'configure' | 'preview' | 'empty'
  const [noteType, setNoteType] = useState('detailed');
  const [language, setLanguage] = useState(() =>
    resolveDefaultLanguage(transcriptionLanguage)
  );
  const [customTitle, setCustomTitle] = useState('');
  const [customTitleError, setCustomTitleError] = useState('');

  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [generatedMeta, setGeneratedMeta] = useState(null);
  const [editorMode, setEditorMode] = useState('edit'); // 'edit' | 'preview'

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [saveTitleError, setSaveTitleError] = useState('');
  const [saveContentError, setSaveContentError] = useState('');
  const [saveError, setSaveError] = useState('');

  const isGeneratingRef = useRef(false);
  const isSavingRef = useRef(false);
  const abortControllerRef = useRef(null);

  const abortInFlightGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setStep('configure');
      setNoteType('detailed');
      setLanguage(resolveDefaultLanguage(transcriptionLanguage));
      setCustomTitle('');
      setCustomTitleError('');
      setDraftTitle('');
      setDraftContent('');
      setGeneratedMeta(null);
      setEditorMode('edit');
      setGenerateError('');
      setSaveTitleError('');
      setSaveContentError('');
      setSaveError('');
      setIsGenerating(false);
      isGeneratingRef.current = false;
    } else {
      abortInFlightGeneration();
    }
  }, [isOpen, recordingId, transcriptionLanguage, abortInFlightGeneration]);

  useEffect(() => {
    return () => {
      abortInFlightGeneration();
    };
  }, [abortInFlightGeneration]);

  const validateOptionalTitle = (value) => {
    if (value.trim().length > 255) {
      return 'Title must be 255 characters or less';
    }
    return '';
  };

  const validateRequiredTitle = (value) => {
    const trimmed = value.trim();
    if (!trimmed) return 'Note title is required';
    if (trimmed.length > 255) return 'Note title must be 255 characters or less';
    return '';
  };

  const validateRequiredContent = (value) => {
    if (!value.trim()) return 'Note content cannot be empty';
    return '';
  };

  const handleClose = () => {
    if (isSavingRef.current) return;
    abortInFlightGeneration();
    isGeneratingRef.current = false;
    setIsGenerating(false);
    onClose?.();
  };

  const runGeneration = async () => {
    if (!recordingId || isGeneratingRef.current || isSavingRef.current) return;

    const titleErr = validateOptionalTitle(customTitle);
    setCustomTitleError(titleErr);
    if (titleErr) return;

    abortInFlightGeneration();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setGenerateError('');
    setSaveError('');

    try {
      const result = await generateAiNotes(recordingId, {
        noteType,
        language,
        title: customTitle,
        signal: controller.signal,
      });

      const rawContent =
        result && typeof result === 'object' && typeof result.content === 'string'
          ? result.content
          : '';

      if (!rawContent.trim()) {
        setDraftTitle('');
        setDraftContent('');
        setGeneratedMeta(null);
        setStep('empty');
        return;
      }

      const resolvedTitle =
        (result?.title || '').trim() ||
        customTitle.trim() ||
        `${NOTE_TYPE_LABELS[noteType] || 'AI Notes'} - ${recordingTitle || 'Recording'}`.slice(
          0,
          255
        );

      setDraftTitle(resolvedTitle.slice(0, 255));
      setDraftContent(rawContent);
      setGeneratedMeta({
        noteType: result?.note_type || noteType,
        language: result?.language || language,
      });
      setSaveTitleError('');
      setSaveContentError('');
      setEditorMode('edit');
      setStep('preview');
    } catch (err) {
      if (isCanceledError(err)) return;
      if (err?.response?.status === 401) return;
      setGenerateError(
        extractApiError(err, 'Unable to generate AI notes right now.')
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleGenerateSubmit = (event) => {
    event.preventDefault();
    runGeneration();
  };

  const handleSaveSubmit = async (event) => {
    event.preventDefault();
    if (isSavingRef.current || isGeneratingRef.current) return;

    const nextTitleErr = validateRequiredTitle(draftTitle);
    const nextContentErr = validateRequiredContent(draftContent);
    setSaveTitleError(nextTitleErr);
    setSaveContentError(nextContentErr);
    if (nextTitleErr || nextContentErr) return;

    isSavingRef.current = true;
    setIsSaving(true);
    setSaveError('');

    try {
      const createdNote = await createNote({
        title: draftTitle.trim(),
        content: draftContent,
        recording_id: recordingId,
        content_type: 'ai_notes',
        structured_content: {
          title: draftTitle.trim(),
          content: draftContent,
          note_type: generatedMeta?.noteType || noteType,
          language: generatedMeta?.language || language,
        },
      });
      onSaved?.(createdNote);
    } catch (err) {
      if (err?.response?.status === 401) return;
      setSaveError(
        extractApiError(err, 'Unable to save note right now. Please try again.')
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const wordCount = draftContent.trim()
    ? draftContent.trim().split(/\s+/).length
    : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? undefined : handleClose}
      maxWidthClass="max-w-2xl"
      title={
        step === 'preview'
          ? 'Review & Save AI Notes'
          : step === 'empty'
          ? 'No AI Notes Returned'
          : 'Generate AI Notes'
      }
      description={
        step === 'preview'
          ? 'This AI draft is not saved yet. Review or edit before saving to My Notes.'
          : step === 'empty'
          ? 'The AI service did not return usable note content for this request.'
          : 'Turn this completed transcript into structured notes in your preferred format and language.'
      }
    >
      <div className="max-h-[75vh] overflow-y-auto px-0.5 py-0.5">
      {step === 'configure' ? (
        <form onSubmit={handleGenerateSubmit} noValidate className="space-y-5">
          {recordingTitle ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>Source transcript:</span>
              <Badge variant="neutral">{recordingTitle}</Badge>
            </div>
          ) : null}

          <fieldset disabled={isGenerating} className="space-y-2">
            <legend className="text-sm font-medium text-ink">
              Note format
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {NOTE_TYPE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = noteType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setNoteType(option.value);
                      if (generateError) setGenerateError('');
                    }}
                    className={[
                      'text-left rounded-xl border p-3 transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                      'disabled:opacity-60 disabled:cursor-not-allowed',
                      selected
                        ? 'bg-accent-soft border-accent text-ink'
                        : 'bg-surface border-border text-ink hover:bg-sunken/70',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Icon
                        size={16}
                        strokeWidth={1.75}
                        className={selected ? 'text-accent' : 'text-ink-secondary'}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-ink">
                        {option.label}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset disabled={isGenerating} className="space-y-2">
            <legend className="text-sm font-medium text-ink inline-flex items-center gap-1.5">
              <Languages size={15} strokeWidth={1.75} className="text-ink-secondary" aria-hidden="true" />
              <span>Output language</span>
            </legend>
            <div className="grid grid-cols-3 gap-2.5">
              {LANGUAGE_OPTIONS.map((option) => {
                const selected = language === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setLanguage(option.value);
                      if (generateError) setGenerateError('');
                    }}
                    className={[
                      'rounded-lg border px-3 py-2 text-left transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                      'disabled:opacity-60 disabled:cursor-not-allowed',
                      selected
                        ? 'bg-accent-soft border-accent text-ink'
                        : 'bg-surface border-border text-ink hover:bg-sunken/70',
                    ].join(' ')}
                  >
                    <div className="text-sm font-medium">{option.label}</div>
                    <div className="text-xs text-ink-muted">
                      {option.nativeLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <Input
            label="Custom title (optional)"
            placeholder="Leave blank to let AI suggest a title"
            value={customTitle}
            maxLength={255}
            onChange={(e) => {
              setCustomTitle(e.target.value);
              if (customTitleError) {
                setCustomTitleError(validateOptionalTitle(e.target.value));
              }
              if (generateError) setGenerateError('');
            }}
            error={customTitleError}
            hint="Optional · Up to 255 characters"
            disabled={isGenerating}
          />

          {isGenerating ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2.5 rounded-lg border border-border bg-elevated px-3.5 py-2.5 text-xs text-ink-secondary"
            >
              <Loader2
                size={16}
                strokeWidth={1.75}
                className="animate-spin text-accent shrink-0"
                aria-hidden="true"
              />
              <span>
                Generating {NOTE_TYPE_LABELS[noteType]?.toLowerCase() || 'AI notes'} in{' '}
                {LANGUAGE_LABELS[language] || language}. This may take a few seconds…
              </span>
            </div>
          ) : null}

          {generateError ? (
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
              <span>{generateError}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button variant="secondary" onClick={handleClose}>
              {isGenerating ? 'Cancel Generation' : 'Cancel'}
            </Button>
            <Button
              type="submit"
              variant="primary"
              leftIcon={Sparkles}
              loading={isGenerating}
            >
              {isGenerating ? 'Generating…' : 'Generate Notes'}
            </Button>
          </div>
        </form>
      ) : step === 'empty' ? (
        <div className="space-y-4">
          <EmptyState
            icon={Sparkles}
            title="No AI notes returned"
            description="No structured note content was returned for this transcript. You can adjust your format or language options and try again."
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={ArrowLeft}
                  disabled={isGenerating}
                  onClick={() => {
                    setGenerateError('');
                    setStep('configure');
                  }}
                >
                  Change Options
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={RefreshCw}
                  loading={isGenerating}
                  onClick={runGeneration}
                >
                  {isGenerating ? 'Regenerating…' : 'Try Again'}
                </Button>
              </div>
            }
          />

          {generateError ? (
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
              <span>{generateError}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-end pt-2 border-t border-border">
            <Button variant="secondary" onClick={handleClose}>
              {isGenerating ? 'Cancel Generation' : 'Close'}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveSubmit} noValidate className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="warning">Unsaved draft</Badge>
              <Badge variant="accent">
                {NOTE_TYPE_LABELS[generatedMeta?.noteType] || generatedMeta?.noteType}
              </Badge>
              <Badge variant="neutral">
                {LANGUAGE_LABELS[generatedMeta?.language] || generatedMeta?.language}
              </Badge>
            </div>
            <span className="text-xs font-mono text-ink-muted tabular-nums">
              {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </span>
          </div>

          <Input
            label="Note title"
            value={draftTitle}
            maxLength={255}
            onChange={(e) => {
              setDraftTitle(e.target.value);
              if (saveTitleError) {
                setSaveTitleError(validateRequiredTitle(e.target.value));
              }
              if (saveError) setSaveError('');
            }}
            onBlur={(e) => setSaveTitleError(validateRequiredTitle(e.target.value))}
            error={saveTitleError}
            disabled={isSaving || isGenerating}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">Note content</span>
              <div
                role="tablist"
                aria-label="Draft view mode"
                className="inline-flex items-center rounded-lg border border-border bg-sunken p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'edit'}
                  disabled={isSaving || isGenerating}
                  onClick={() => setEditorMode('edit')}
                  className={[
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-[color,background-color] duration-150 cursor-pointer',
                    editorMode === 'edit'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  <Edit3 size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorMode === 'preview'}
                  disabled={isSaving || isGenerating}
                  onClick={() => setEditorMode('preview')}
                  className={[
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-[color,background-color] duration-150 cursor-pointer',
                    editorMode === 'preview'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  <Eye size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Preview</span>
                </button>
              </div>
            </div>

            {editorMode === 'edit' ? (
              <Textarea
                aria-label="Note content"
                rows={11}
                value={draftContent}
                onChange={(e) => {
                  setDraftContent(e.target.value);
                  if (saveContentError) {
                    setSaveContentError(validateRequiredContent(e.target.value));
                  }
                  if (saveError) setSaveError('');
                }}
                error={saveContentError}
                disabled={isSaving || isGenerating}
                textareaClassName="leading-relaxed min-h-[240px] max-h-[42vh] resize-y"
              />
            ) : (
              <div className="rounded-lg border border-border bg-paper/60 p-4 min-h-[240px] max-h-[42vh] overflow-y-auto">
                <FormattedNotePreview content={draftContent} />
              </div>
            )}

            {editorMode === 'preview' && saveContentError ? (
              <p
                role="alert"
                className="inline-flex items-center gap-1.5 text-xs text-danger"
              >
                <AlertCircle
                  size={14}
                  strokeWidth={1.75}
                  className="shrink-0"
                  aria-hidden="true"
                />
                <span>{saveContentError}</span>
              </p>
            ) : null}
          </div>

          {generateError || saveError ? (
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
              <span>{saveError || generateError}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                leftIcon={ArrowLeft}
                disabled={isSaving || isGenerating}
                onClick={() => {
                  setGenerateError('');
                  setSaveError('');
                  setStep('configure');
                }}
              >
                Change Options
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                loading={isGenerating}
                disabled={isSaving}
                onClick={runGeneration}
              >
                Regenerate
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={handleClose}
                disabled={isSaving}
              >
                Discard
              </Button>
              <Button
                type="submit"
                variant="primary"
                leftIcon={Save}
                loading={isSaving}
                disabled={isGenerating}
              >
                Save to My Notes
              </Button>
            </div>
          </div>
        </form>
      )}
      </div>
    </Modal>
  );
}
