import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Eraser,
  FileText,
  HelpCircle,
  Languages,
  Layers,
  Loader2,
  PenLine,
  Sparkles,
} from 'lucide-react';
import {
  extractAiApiError,
  generateWorkspaceContent,
  hasUsableWorkspaceResult,
  isAiRequestCanceled,
  MAX_FLASHCARD_COUNT,
  MAX_QUESTION_COUNT,
  MAX_TRANSLATION_TEXT_LENGTH,
  MAX_WORKSPACE_TEXT_LENGTH,
  MIN_FLASHCARD_COUNT,
  MIN_QUESTION_COUNT,
  QUESTION_DIFFICULTY_OPTIONS,
  QUESTION_TYPE_OPTIONS,
  REWRITE_TONE_OPTIONS,
  WORKSPACE_LANGUAGES,
  WORKSPACE_NOTE_TYPES,
  WORKSPACE_TOOL_OPTIONS,
} from '../api/aiWorkspace';
import AiWorkspaceResult from '../components/ai/AiWorkspaceResult';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Input, { Textarea } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';

const TOOL_ICONS = {
  notes: FileText,
  summary: ClipboardList,
  rewrite: PenLine,
  translation: Languages,
  questions: HelpCircle,
  flashcards: Layers,
};

const TOOL_ACTION_LABELS = {
  notes: 'Generate AI Notes',
  summary: 'Generate AI Summary',
  rewrite: 'Rewrite Text',
  translation: 'Translate Text',
  questions: 'Generate Questions',
  flashcards: 'Generate Flashcards',
};

export default function AiWorkspace() {
  const location = useLocation();
  const { showToast } = useToast();

  // Tool selection & shared text input
  const [selectedTool, setSelectedTool] = useState('notes');
  const [text, setText] = useState('');

  // Shared language option (for notes, summary, rewrite, questions, flashcards)
  const [language, setLanguage] = useState('en');

  // Tool-specific options
  const [noteType, setNoteType] = useState('detailed');
  const [customTitle, setCustomTitle] = useState('');
  const [tone, setTone] = useState('professional');
  const [sourceLanguage, setSourceLanguage] = useState(''); // '' -> auto-detect (null)
  const [targetLanguage, setTargetLanguage] = useState('hi');
  const [questionType, setQuestionType] = useState('mixed');
  const [difficulty, setDifficulty] = useState('medium');
  const [questionCount, setQuestionCount] = useState(5);
  const [flashcardCount, setFlashcardCount] = useState(10);

  // Generation state — keep generatedOutput intact if a later regeneration fails
  const [isGenerating, setIsGenerating] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [generatedOutput, setGeneratedOutput] = useState(null);

  const isGeneratingRef = useRef(false);
  const abortControllerRef = useRef(null);
  const prefillAppliedRef = useRef('');

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  // Optional prefill via route state (e.g., future links from Notes or Recordings)
  useEffect(() => {
    const prefillText = location.state?.prefillText;
    if (typeof prefillText !== 'string' || !prefillText.trim()) return;

    const key = `${location.key}:${prefillText.length}`;
    if (prefillAppliedRef.current === key) return;
    prefillAppliedRef.current = key;

    setText(prefillText);
    if (
      typeof location.state?.prefillTool === 'string' &&
      WORKSPACE_TOOL_OPTIONS.some((t) => t.value === location.state.prefillTool)
    ) {
      setSelectedTool(location.state.prefillTool);
    }
    if (typeof location.state?.prefillTitle === 'string') {
      setCustomTitle(location.state.prefillTitle.trim().slice(0, 255));
    }
  }, [location.key, location.state]);

  useEffect(() => {
    return () => {
      abortInFlight();
    };
  }, [abortInFlight]);

  const maxCharsForTool =
    selectedTool === 'translation'
      ? MAX_TRANSLATION_TEXT_LENGTH
      : MAX_WORKSPACE_TEXT_LENGTH;

  const trimmedLength = text.trim().length;
  const isOverLimit = text.length > maxCharsForTool;

  const sameLanguageError =
    selectedTool === 'translation' &&
    sourceLanguage &&
    sourceLanguage === targetLanguage
      ? 'Source and target languages must be different.'
      : '';

  const activeToolMeta = useMemo(
    () => WORKSPACE_TOOL_OPTIONS.find((item) => item.value === selectedTool),
    [selectedTool]
  );

  const validateBeforeSubmit = () => {
    if (!text.trim()) {
      return 'Please paste or enter text to process.';
    }
    if (text.length > maxCharsForTool) {
      return selectedTool === 'translation'
        ? `Translation input cannot exceed ${MAX_TRANSLATION_TEXT_LENGTH.toLocaleString()} characters.`
        : `Input text cannot exceed ${MAX_WORKSPACE_TEXT_LENGTH.toLocaleString()} characters.`;
    }
    if (selectedTool === 'notes' && customTitle.trim().length > 255) {
      return 'Custom title must be 255 characters or less.';
    }
    if (sameLanguageError) {
      return sameLanguageError;
    }
    if (selectedTool === 'questions') {
      const parsed = Number(questionCount);
      if (
        !Number.isInteger(parsed) ||
        parsed < MIN_QUESTION_COUNT ||
        parsed > MAX_QUESTION_COUNT
      ) {
        return `Question count must be between ${MIN_QUESTION_COUNT} and ${MAX_QUESTION_COUNT}.`;
      }
    }
    if (selectedTool === 'flashcards') {
      const parsed = Number(flashcardCount);
      if (
        !Number.isInteger(parsed) ||
        parsed < MIN_FLASHCARD_COUNT ||
        parsed > MAX_FLASHCARD_COUNT
      ) {
        return `Flashcard count must be between ${MIN_FLASHCARD_COUNT} and ${MAX_FLASHCARD_COUNT}.`;
      }
    }
    return '';
  };

  const runGeneration = async () => {
    if (isGeneratingRef.current) return;

    const formErr = validateBeforeSubmit();
    setValidationError(formErr);
    if (formErr) return;

    abortInFlight();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setApiError('');

    try {
      const data = await generateWorkspaceContent(
        {
          tool: selectedTool,
          text,
          language,
          noteType,
          title: customTitle,
          sourceLanguage: sourceLanguage || null,
          targetLanguage,
          tone,
          questionType,
          difficulty,
          questionCount,
          flashcardCount,
        },
        { signal: controller.signal }
      );

      setGeneratedOutput(data);

      if (!hasUsableWorkspaceResult(data)) {
        showToast({
          title: 'Empty response',
          message: 'The AI service returned no usable content for this request.',
          variant: 'info',
        });
      }
    } catch (err) {
      if (isAiRequestCanceled(err)) return;
      if (err?.response?.status === 401) return;

      const message = extractAiApiError(
        err,
        'Unable to generate AI content right now.'
      );
      setApiError(message);
      showToast({
        title: 'Generation failed',
        message,
        variant: 'error',
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    runGeneration();
  };

  const handleCancelGeneration = () => {
    abortInFlight();
    isGeneratingRef.current = false;
    setIsGenerating(false);
  };

  const handleSelectTool = (nextTool) => {
    if (isGenerating) return;
    setSelectedTool(nextTool);
    setValidationError('');
    setApiError('');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-border pb-5">
        <div className="space-y-1.5">
          <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">
            AI Workspace
          </h1>
          <p className="text-sm text-ink-secondary">
            Paste notes, transcripts, or study material to generate structured
            notes, summaries, rewrites, translations, quizzes, and flashcards.
          </p>
        </div>

        <Badge variant="accent" className="self-start sm:self-auto">
          <Sparkles size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>6 AI Tools</span>
        </Badge>
      </header>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-surface border border-border rounded-xl p-5 sm:p-6 space-y-6"
      >
        {/* 1. Tool Selector */}
        <fieldset disabled={isGenerating} className="space-y-2.5">
          <legend className="text-sm font-medium text-ink">
            Select AI tool
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {WORKSPACE_TOOL_OPTIONS.map((toolOption) => {
              const Icon = TOOL_ICONS[toolOption.value] || BookOpen;
              const isSelected = selectedTool === toolOption.value;
              return (
                <button
                  key={toolOption.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectTool(toolOption.value)}
                  className={[
                    'text-left rounded-xl border p-3.5 transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                    'disabled:opacity-60 disabled:cursor-not-allowed',
                    isSelected
                      ? 'bg-accent-soft border-accent text-ink'
                      : 'bg-surface border-border text-ink hover:bg-sunken/70',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Icon
                      size={16}
                      strokeWidth={1.75}
                      className={isSelected ? 'text-accent' : 'text-ink-secondary'}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-ink">
                      {toolOption.label}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    {toolOption.description}
                  </p>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* 2. Source Text Input */}
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ai-workspace-text-input"
              className="text-sm font-medium text-ink select-none"
            >
              Source content
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={Eraser}
              disabled={!text || isGenerating}
              onClick={() => {
                setText('');
                setValidationError('');
                setApiError('');
              }}
            >
              Clear text
            </Button>
          </div>

          <Textarea
            id="ai-workspace-text-input"
            rows={7}
            value={text}
            placeholder="Paste lecture notes, meeting transcripts, articles, or paragraphs here..."
            onChange={(e) => {
              setText(e.target.value);
              if (validationError) setValidationError('');
              if (apiError) setApiError('');
            }}
            error={
              validationError && !sameLanguageError ? validationError : ''
            }
            disabled={isGenerating}
            textareaClassName="leading-relaxed min-h-[160px] resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">
              {selectedTool === 'translation'
                ? `Translation accepts up to ${MAX_TRANSLATION_TEXT_LENGTH.toLocaleString()} characters.`
                : `Active tool: ${activeToolMeta?.label || selectedTool} · Up to ${MAX_WORKSPACE_TEXT_LENGTH.toLocaleString()} characters.`}
            </span>
            <span
              className={[
                'font-mono tabular-nums',
                isOverLimit ? 'text-danger font-medium' : 'text-ink-muted',
              ].join(' ')}
            >
              {text.length.toLocaleString()} / {maxCharsForTool.toLocaleString()}
              {trimmedLength === 0 && text.length > 0 ? ' (whitespace only)' : ''}
            </span>
          </div>
        </div>

        {/* 3. Tool-Specific Options */}
        <div className="pt-2 border-t border-border space-y-4">
          {selectedTool === 'notes' ? (
            <div className="space-y-4">
              <fieldset disabled={isGenerating} className="space-y-2">
                <legend className="text-sm font-medium text-ink">
                  Note format
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {WORKSPACE_NOTE_TYPES.map((option) => {
                    const selected = noteType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setNoteType(option.value)}
                        className={[
                          'rounded-lg border px-3 py-2.5 text-left transition-[color,background-color,border-color] duration-150 cursor-pointer',
                          selected
                            ? 'bg-accent-soft border-accent text-ink'
                            : 'bg-surface border-border text-ink hover:bg-sunken/70',
                        ].join(' ')}
                      >
                        <div className="text-sm font-medium">{option.label}</div>
                        <div className="text-xs text-ink-secondary mt-0.5">
                          {option.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <Input
                label="Custom title (optional)"
                placeholder="Leave blank for an AI-generated title"
                value={customTitle}
                maxLength={255}
                onChange={(e) => {
                  setCustomTitle(e.target.value);
                  if (validationError) setValidationError('');
                }}
                disabled={isGenerating}
                hint="Optional · Up to 255 characters"
              />
            </div>
          ) : null}

          {selectedTool === 'rewrite' ? (
            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-medium text-ink">
                Rewriting tone
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {REWRITE_TONE_OPTIONS.map((option) => {
                  const selected = tone === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTone(option.value)}
                      className={[
                        'rounded-lg border px-3 py-2 text-sm font-medium text-center transition-[color,background-color,border-color] duration-150 cursor-pointer',
                        selected
                          ? 'bg-accent-soft border-accent text-ink'
                          : 'bg-surface border-border text-ink hover:bg-sunken/70',
                      ].join(' ')}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          {selectedTool === 'translation' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="ai-workspace-source-lang"
                  className="text-sm font-medium text-ink"
                >
                  Source language
                </label>
                <select
                  id="ai-workspace-source-lang"
                  value={sourceLanguage}
                  disabled={isGenerating}
                  onChange={(e) => {
                    setSourceLanguage(e.target.value);
                    if (validationError) setValidationError('');
                    if (apiError) setApiError('');
                  }}
                  className="w-full h-10 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent disabled:bg-sunken disabled:text-ink-muted"
                >
                  <option value="">Auto-detect language</option>
                  {WORKSPACE_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} ({lang.nativeLabel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ai-workspace-target-lang"
                  className="text-sm font-medium text-ink"
                >
                  Target language
                </label>
                <select
                  id="ai-workspace-target-lang"
                  value={targetLanguage}
                  disabled={isGenerating}
                  onChange={(e) => {
                    setTargetLanguage(e.target.value);
                    if (validationError) setValidationError('');
                    if (apiError) setApiError('');
                  }}
                  className="w-full h-10 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent disabled:bg-sunken disabled:text-ink-muted"
                >
                  {WORKSPACE_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} ({lang.nativeLabel})
                    </option>
                  ))}
                </select>
              </div>

              {sameLanguageError ? (
                <p
                  role="alert"
                  className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-danger"
                >
                  <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{sameLanguageError}</span>
                </p>
              ) : null}
            </div>
          ) : null}

          {selectedTool === 'questions' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="ai-workspace-qtype"
                  className="text-sm font-medium text-ink"
                >
                  Question type
                </label>
                <select
                  id="ai-workspace-qtype"
                  value={questionType}
                  disabled={isGenerating}
                  onChange={(e) => setQuestionType(e.target.value)}
                  className="w-full h-10 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent disabled:bg-sunken disabled:text-ink-muted"
                >
                  {QUESTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ai-workspace-difficulty"
                  className="text-sm font-medium text-ink"
                >
                  Difficulty
                </label>
                <select
                  id="ai-workspace-difficulty"
                  value={difficulty}
                  disabled={isGenerating}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full h-10 bg-surface text-ink text-sm rounded-lg border border-border px-3 focus:border-accent disabled:bg-sunken disabled:text-ink-muted"
                >
                  {QUESTION_DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Question count (1–20)"
                type="number"
                min={MIN_QUESTION_COUNT}
                max={MAX_QUESTION_COUNT}
                value={questionCount}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuestionCount(val === '' ? '' : Number(val));
                  if (validationError) setValidationError('');
                }}
                disabled={isGenerating}
              />
            </div>
          ) : null}

          {selectedTool === 'flashcards' ? (
            <div className="max-w-xs">
              <Input
                label="Number of flashcards (1–20)"
                type="number"
                min={MIN_FLASHCARD_COUNT}
                max={MAX_FLASHCARD_COUNT}
                value={flashcardCount}
                onChange={(e) => {
                  const val = e.target.value;
                  setFlashcardCount(val === '' ? '' : Number(val));
                  if (validationError) setValidationError('');
                }}
                disabled={isGenerating}
                hint="Generates 1 to 20 front/back study cards"
              />
            </div>
          ) : null}

          {/* Shared Output Language Selector for non-translation tools */}
          {selectedTool !== 'translation' ? (
            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-medium text-ink">
                Output language
              </legend>
              <div className="grid grid-cols-3 gap-2.5 max-w-md">
                {WORKSPACE_LANGUAGES.map((lang) => {
                  const selected = language === lang.value;
                  return (
                    <button
                      key={lang.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setLanguage(lang.value)}
                      className={[
                        'rounded-lg border px-3 py-2 text-left transition-[color,background-color,border-color] duration-150 cursor-pointer',
                        selected
                          ? 'bg-accent-soft border-accent text-ink'
                          : 'bg-surface border-border text-ink hover:bg-sunken/70',
                      ].join(' ')}
                    >
                      <div className="text-sm font-medium">{lang.label}</div>
                      <div className="text-xs text-ink-muted">
                        {lang.nativeLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
        </div>

        {/* Loading / API Error Status */}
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
              Running {activeToolMeta?.label || selectedTool}. This may take a
              few seconds…
            </span>
          </div>
        ) : null}

        {apiError ? (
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
            <span>
              {apiError}
              {generatedOutput
                ? ' Your previous generated output below has been preserved.'
                : ''}
            </span>
          </div>
        ) : null}

        {/* Form Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
          {isGenerating ? (
            <Button
              type="button"
              variant="secondary"
              onClick={handleCancelGeneration}
            >
              Cancel
            </Button>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            leftIcon={Sparkles}
            loading={isGenerating}
            disabled={isOverLimit || Boolean(sameLanguageError)}
          >
            {isGenerating
              ? 'Generating…'
              : TOOL_ACTION_LABELS[selectedTool] || 'Generate'}
          </Button>
        </div>
      </form>

      {/* Generated Output Panel */}
      <AiWorkspaceResult output={generatedOutput} onRetry={runGeneration} />
    </div>
  );
}
