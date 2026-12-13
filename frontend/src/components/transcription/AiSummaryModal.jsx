import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ClipboardList,
  Copy,
  Languages,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react';
import {
  extractAiApiError,
  isAiRequestCanceled,
  WORKSPACE_LANGUAGES,
} from '../../api/aiWorkspace';
import { createNote } from '../../api/notes';
import { generateAiSummary } from '../../api/transcriptions';
import {
  copyTextToClipboard,
  formatAiSummaryAsNoteContent,
  getAiLanguageLabel,
  resolveDefaultAiLanguage,
} from '../../lib/aiFormatting';
import AiSummaryDisplay from '../ai/AiSummaryDisplay';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import { useToast } from '../ui/Toast';

export default function AiSummaryModal({
  isOpen,
  recordingId,
  recordingTitle = '',
  transcriptionLanguage = '',
  onClose,
  onSaved,
}) {
  const { showToast } = useToast();

  const [step, setStep] = useState('configure'); // 'configure' | 'result' | 'empty'
  const [language, setLanguage] = useState(() =>
    resolveDefaultAiLanguage(transcriptionLanguage)
  );
  const [summaryData, setSummaryData] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTitleError, setNoteTitleError] = useState('');
  const [copied, setCopied] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');

  const [isSaving, setIsSaving] = useState(false);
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
      setLanguage(resolveDefaultAiLanguage(transcriptionLanguage));
      setSummaryData(null);
      setNoteTitle(
        `Summary - ${recordingTitle || 'Recording'}`.slice(0, 255)
      );
      setNoteTitleError('');
      setCopied(false);
      setGenerateError('');
      setSaveError('');
      setIsGenerating(false);
      isGeneratingRef.current = false;
    } else {
      abortInFlightGeneration();
    }
  }, [
    isOpen,
    recordingId,
    recordingTitle,
    transcriptionLanguage,
    abortInFlightGeneration,
  ]);

  useEffect(() => {
    return () => {
      abortInFlightGeneration();
    };
  }, [abortInFlightGeneration]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleClose = () => {
    if (isSavingRef.current) return;
    abortInFlightGeneration();
    isGeneratingRef.current = false;
    setIsGenerating(false);
    onClose?.();
  };

  const runGeneration = async () => {
    if (!recordingId || isGeneratingRef.current || isSavingRef.current) return;

    abortInFlightGeneration();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setGenerateError('');
    setSaveError('');

    try {
      const result = await generateAiSummary(recordingId, {
        language,
        signal: controller.signal,
      });

      const hasUsableSummary =
        result &&
        typeof result === 'object' &&
        typeof result.summary === 'string' &&
        result.summary.trim().length > 0;

      if (!hasUsableSummary) {
        if (summaryData) {
          setGenerateError(
            'The AI service returned an empty summary. Your previous summary has been preserved.'
          );
        } else {
          setSummaryData(null);
          setStep('empty');
        }
        return;
      }

      setSummaryData(result);
      if (!noteTitle.trim()) {
        setNoteTitle(
          `Summary - ${recordingTitle || 'Recording'}`.slice(0, 255)
        );
      }
      setStep('result');
    } catch (err) {
      if (isAiRequestCanceled(err)) return;
      if (err?.response?.status === 401) return;
      setGenerateError(
        extractAiApiError(err, 'Unable to generate summary right now.')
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

  const handleCopySummary = async () => {
    if (!summaryData) return;
    const formatted = formatAiSummaryAsNoteContent(summaryData);
    const ok = await copyTextToClipboard(formatted);
    if (ok) {
      setCopied(true);
      showToast({
        title: 'Summary copied',
        message: 'Summary, key points, and action items copied to clipboard.',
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

  const handleSaveAsNote = async (event) => {
    event.preventDefault();
    if (!summaryData || isSavingRef.current || isGeneratingRef.current) return;

    const trimmedTitle = noteTitle.trim();
    if (!trimmedTitle) {
      setNoteTitleError('Note title is required');
      return;
    }
    if (trimmedTitle.length > 255) {
      setNoteTitleError('Note title must be 255 characters or less');
      return;
    }

    const content = formatAiSummaryAsNoteContent(summaryData);
    if (!content.trim()) {
      setSaveError('Summary content is empty and cannot be saved.');
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);
    setSaveError('');
    setNoteTitleError('');

    try {
      const createdNote = await createNote({
        title: trimmedTitle,
        content,
        recording_id: recordingId,
        content_type: 'ai_summary',
        structured_content: summaryData,
      });
      onSaved?.(createdNote);
    } catch (err) {
      if (err?.response?.status === 401) return;
      setSaveError(
        extractAiApiError(
          err,
          'Unable to save summary note right now. Please try again.'
        )
      );
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSaving ? undefined : handleClose}
      maxWidthClass="max-w-2xl"
      title={
        step === 'result'
          ? 'Transcription AI Summary'
          : step === 'empty'
          ? 'No Summary Returned'
          : 'Generate AI Summary'
      }
      description={
        step === 'result'
          ? 'Review the summary, key points, and action items. Copy or save as a note linked to this recording.'
          : step === 'empty'
          ? 'The AI service did not return usable summary content for this transcript.'
          : 'Generate a concise summary, key takeaways, and action items from this completed transcript.'
      }
    >
      <div className="max-h-[75vh] overflow-y-auto px-0.5 py-0.5">
        {step === 'configure' ? (
          <form
            onSubmit={handleGenerateSubmit}
            noValidate
            className="space-y-5"
          >
            {recordingTitle ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span>Source transcript:</span>
                <Badge variant="neutral">{recordingTitle}</Badge>
              </div>
            ) : null}

            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-medium text-ink inline-flex items-center gap-1.5">
                <Languages
                  size={15}
                  strokeWidth={1.75}
                  className="text-ink-secondary"
                  aria-hidden="true"
                />
                <span>Summary language</span>
              </legend>
              <div className="grid grid-cols-3 gap-2.5">
                {WORKSPACE_LANGUAGES.map((option) => {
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
                  Summarizing transcript in {getAiLanguageLabel(language)}. This
                  may take a few seconds…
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
                leftIcon={ClipboardList}
                loading={isGenerating}
              >
                {isGenerating ? 'Summarizing…' : 'Generate Summary'}
              </Button>
            </div>
          </form>
        ) : step === 'empty' ? (
          <div className="space-y-4">
            <EmptyState
              icon={ClipboardList}
              title="No summary returned"
              description="The AI service returned an empty summary for this transcript. Try regenerating or switching the summary language."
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
                    Change Language
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={RefreshCw}
                    loading={isGenerating}
                    onClick={runGeneration}
                  >
                    {isGenerating ? 'Summarizing…' : 'Try Again'}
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
          <form onSubmit={handleSaveAsNote} noValidate className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="warning">Unsaved summary</Badge>
                <Badge variant="neutral">
                  {getAiLanguageLabel(summaryData?.language || language)}
                </Badge>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={copied ? Check : Copy}
                onClick={handleCopySummary}
                disabled={isSaving}
              >
                {copied ? 'Copied' : 'Copy Summary'}
              </Button>
            </div>

            <AiSummaryDisplay data={summaryData} />

            <div className="pt-3 border-t border-border space-y-3">
              <Input
                label="Save summary as note"
                value={noteTitle}
                maxLength={255}
                onChange={(e) => {
                  setNoteTitle(e.target.value);
                  if (noteTitleError) setNoteTitleError('');
                  if (saveError) setSaveError('');
                }}
                error={noteTitleError}
                disabled={isSaving || isGenerating}
                hint="Associates the saved note with this recording."
              />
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
                  type="button"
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
                  Change Language
                </Button>
                <Button
                  type="button"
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
                  type="button"
                  variant="secondary"
                  onClick={handleClose}
                  disabled={isSaving}
                >
                  Close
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
