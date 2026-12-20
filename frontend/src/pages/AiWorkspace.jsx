import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AudioLines,
  BookOpen,
  CheckSquare,
  ClipboardList,
  Eraser,
  FileText,
  HelpCircle,
  Languages,
  Layers,
  Loader2,
  MessageSquare,
  PenLine,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  extractActionItemsFromNote,
  extractActionItemsFromRecording,
  extractActionItemsFromText,
  fetchActionItems,
  MAX_ACTION_ITEM_TEXT_LENGTH,
} from '../api/actionItems';
import { fetchAiSettings, isAiLockedError } from '../api/aiConfig';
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
import { fetchNotes } from '../api/notes';
import { fetchRecordings } from '../api/recordings';
import AiLockedState from '../components/ai/AiLockedState';
import AiWorkspaceResult from '../components/ai/AiWorkspaceResult';
import AskRecordingsPanel from '../components/ai/AskRecordingsPanel';
import ExtractedActionItemsList from '../components/ai/ExtractedActionItemsList';
import SavedActionItemsSection from '../components/ai/SavedActionItemsSection';
import SemanticSearchPanel from '../components/ai/SemanticSearchPanel';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import Input, { Select, Textarea } from '../components/ui/Input';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';

const DISCOVERY_TOOLS = [
  {
    value: 'ask',
    label: 'Ask My Recordings',
    description:
      'Ask questions across your notes and transcripts with timestamp citations.',
  },
  {
    value: 'semantic',
    label: 'Semantic Search',
    description:
      'Search your notes and completed recordings by meaning and concepts.',
  },
];

const GENERATOR_TOOLS = [
  ...WORKSPACE_TOOL_OPTIONS,
  {
    value: 'action_items',
    label: 'Action Items',
    description: 'Extract tasks with assignee & deadline and track progress.',
  },
];

const ALL_WORKSPACE_TOOLS = [...DISCOVERY_TOOLS, ...GENERATOR_TOOLS];

const TOOL_ICONS = {
  ask: MessageSquare,
  semantic: Search,
  notes: FileText,
  summary: ClipboardList,
  rewrite: PenLine,
  translation: Languages,
  questions: HelpCircle,
  flashcards: Layers,
  action_items: CheckSquare,
};

const TOOL_ACTION_LABELS = {
  notes: 'Generate AI Notes',
  summary: 'Generate AI Summary',
  rewrite: 'Rewrite Text',
  translation: 'Translate Text',
  questions: 'Generate Questions',
  flashcards: 'Generate Flashcards',
  action_items: 'Extract Action Items',
};

const ACTION_SOURCE_OPTIONS = [
  { value: 'note', label: 'From Note', icon: FileText },
  { value: 'recording', label: 'From Recording', icon: AudioLines },
  { value: 'text', label: 'Pasted Text', icon: PenLine },
];

export default function AiWorkspace() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const initialToolParam = searchParams.get('tool');
  const initialTool = ALL_WORKSPACE_TOOLS.some(
    (t) => t.value === initialToolParam
  )
    ? initialToolParam
    : 'notes';

  // Tool selection & shared text input
  const [selectedTool, setSelectedTool] = useState(initialTool);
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

  // Action Items extraction & persistence state
  const [actionSourceType, setActionSourceType] = useState('note');
  const [selectedNoteId, setSelectedNoteId] = useState('');
  const [selectedRecordingId, setSelectedRecordingId] = useState('');
  const [extractedActionResult, setExtractedActionResult] = useState(null);

  const [notesCatalog, setNotesCatalog] = useState([]);
  const [recordingsCatalog, setRecordingsCatalog] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [savedActionItems, setSavedActionItems] = useState([]);
  const [savedItemsLoading, setSavedItemsLoading] = useState(true);
  const [savedItemsError, setSavedItemsError] = useState('');
  const [aiAccess, setAiAccess] = useState({
    loading: true,
    unlocked: false,
    mode: 'unset',
    reason: '',
  });

  // Generation state — keep generatedOutput / extractedActionResult intact if a later retry fails
  const [isGenerating, setIsGenerating] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [generatedOutput, setGeneratedOutput] = useState(null);

  const isGeneratingRef = useRef(false);
  const abortControllerRef = useRef(null);
  const generationRequestIdRef = useRef(0);
  const prefillAppliedRef = useRef('');

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const loadSavedActionItems = useCallback(async (signal) => {
    setSavedItemsLoading(true);
    setSavedItemsError('');
    try {
      const items = await fetchActionItems({ signal });
      if (!signal?.aborted) {
        setSavedActionItems(items);
      }
    } catch (err) {
      if (signal?.aborted || isAiRequestCanceled(err)) return;
      if (err?.response?.status === 401) return;
      setSavedItemsError(
        extractAiApiError(err, 'Unable to load saved action items right now.')
      );
    } finally {
      if (!signal?.aborted) {
        setSavedItemsLoading(false);
      }
    }
  }, []);

  const refreshAiAccess = useCallback(async (signal) => {
    try {
      const cfg = await fetchAiSettings({ signal });
      if (signal?.aborted) return;
      setAiAccess({
        loading: false,
        unlocked: Boolean(cfg?.ai_access_unlocked),
        mode: cfg?.mode || cfg?.selected_provider || 'unset',
        reason: cfg?.ai_lock_reason || '',
      });
    } catch (err) {
      if (signal?.aborted || isAiRequestCanceled(err)) return;
      if (err?.response?.status === 401) return;
      setAiAccess((prev) => ({
        ...prev,
        loading: false,
      }));
    }
  }, []);

  const handleAiLocked = useCallback(
    (detailMessage) => {
      setAiAccess((prev) => ({
        loading: false,
        unlocked: false,
        mode: prev.mode,
        reason:
          (typeof detailMessage === 'string' && detailMessage.trim()) ||
          prev.reason ||
          'AI Workspace is locked. Check Settings -> AI & API Key.',
      }));
      refreshAiAccess();
    },
    [refreshAiAccess]
  );

  // Load AI provider status, saved action items, and notes/recordings catalogs on mount
  useEffect(() => {
    const controller = new AbortController();
    refreshAiAccess(controller.signal);
    loadSavedActionItems(controller.signal);

    setCatalogLoading(true);
    Promise.allSettled([
      fetchNotes({ signal: controller.signal }),
      fetchRecordings({ signal: controller.signal }),
    ]).then(([notesRes, recordingsRes]) => {
      if (controller.signal.aborted) return;

      if (notesRes.status === 'fulfilled') {
        const list = notesRes.value;
        setNotesCatalog(list);
        setSelectedNoteId((prev) =>
          prev || (list[0]?.id ? String(list[0].id) : '')
        );
      }
      if (recordingsRes.status === 'fulfilled') {
        const list = recordingsRes.value;
        setRecordingsCatalog(list);
        setSelectedRecordingId((prev) =>
          prev || (list[0]?.id ? String(list[0].id) : '')
        );
      }
      setCatalogLoading(false);
    });

    return () => controller.abort();
  }, [loadSavedActionItems, refreshAiAccess]);

  // Apply optional route prefill (e.g., shortcuts from NoteDetail or TranscriptionPanel)
  useEffect(() => {
    const prefillTool = location.state?.prefillTool;
    const prefillText = location.state?.prefillText;
    const prefillSourceType = location.state?.prefillSourceType;
    const prefillSourceId = location.state?.prefillSourceId;
    const prefillTitle = location.state?.prefillTitle;

    if (!prefillTool && !prefillText && !prefillSourceType) return;

    const key = `${location.key}:${prefillTool || ''}:${prefillSourceType || ''}:${prefillSourceId || ''}`;
    if (prefillAppliedRef.current === key) return;
    prefillAppliedRef.current = key;

    if (
      typeof prefillTool === 'string' &&
      ALL_WORKSPACE_TOOLS.some((t) => t.value === prefillTool)
    ) {
      setSelectedTool(prefillTool);
      setSearchParams({ tool: prefillTool }, { replace: true });
    }
    if (typeof prefillText === 'string' && prefillText.trim()) {
      setText(prefillText);
    }
    if (typeof prefillTitle === 'string') {
      setCustomTitle(prefillTitle.trim().slice(0, 255));
    }
    if (prefillSourceType === 'note' && prefillSourceId) {
      setActionSourceType('note');
      setSelectedNoteId(String(prefillSourceId));
    } else if (prefillSourceType === 'recording' && prefillSourceId) {
      setActionSourceType('recording');
      setSelectedRecordingId(String(prefillSourceId));
    }
  }, [location.key, location.state, setSearchParams]);

  useEffect(() => {
    return () => {
      abortInFlight();
    };
  }, [abortInFlight]);

  const notesById = useMemo(
    () => new Map(notesCatalog.map((n) => [n.id, n.title || `Note #${n.id}`])),
    [notesCatalog]
  );

  const recordingsById = useMemo(
    () =>
      new Map(
        recordingsCatalog.map((r) => [r.id, r.title || `Recording #${r.id}`])
      ),
    [recordingsCatalog]
  );

  const isActionTextSource =
    selectedTool === 'action_items' && actionSourceType === 'text';
  const showSourceTextarea =
    selectedTool !== 'action_items' || isActionTextSource;

  const maxCharsForTool =
    selectedTool === 'translation'
      ? MAX_TRANSLATION_TEXT_LENGTH
      : selectedTool === 'action_items'
      ? MAX_ACTION_ITEM_TEXT_LENGTH
      : MAX_WORKSPACE_TEXT_LENGTH;

  const trimmedLength = text.trim().length;
  const isOverLimit = showSourceTextarea && text.length > maxCharsForTool;

  const sameLanguageError =
    selectedTool === 'translation' &&
    sourceLanguage &&
    sourceLanguage === targetLanguage
      ? 'Source and target languages must be different.'
      : '';

  const activeToolMeta = useMemo(
    () => ALL_WORKSPACE_TOOLS.find((item) => item.value === selectedTool),
    [selectedTool]
  );

  const validateBeforeSubmit = () => {
    if (selectedTool === 'action_items') {
      if (actionSourceType === 'note') {
        return selectedNoteId ? '' : 'Please select a note to extract action items from.';
      }
      if (actionSourceType === 'recording') {
        return selectedRecordingId
          ? ''
          : 'Please select a recording with a completed transcription.';
      }
      if (!text.trim()) {
        return 'Please paste or enter text to extract action items.';
      }
      if (text.length > MAX_ACTION_ITEM_TEXT_LENGTH) {
        return `Action item extraction input cannot exceed ${MAX_ACTION_ITEM_TEXT_LENGTH.toLocaleString()} characters.`;
      }
      return '';
    }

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
    const requestId = generationRequestIdRef.current + 1;
    generationRequestIdRef.current = requestId;

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setApiError('');

    try {
      if (selectedTool === 'action_items') {
        let data;
        let sourceLabel = 'Pasted Text';

        if (actionSourceType === 'note') {
          const noteId = Number(selectedNoteId);
          data = await extractActionItemsFromNote(noteId, {
            signal: controller.signal,
          });
          sourceLabel = notesById.get(noteId) || `Note #${noteId}`;
        } else if (actionSourceType === 'recording') {
          const recordingId = Number(selectedRecordingId);
          data = await extractActionItemsFromRecording(recordingId, {
            signal: controller.signal,
          });
          sourceLabel =
            recordingsById.get(recordingId) || `Recording #${recordingId}`;
        } else {
          data = await extractActionItemsFromText(text, {
            signal: controller.signal,
          });
        }

        if (
          controller.signal.aborted ||
          generationRequestIdRef.current !== requestId
        ) {
          return;
        }
        setExtractedActionResult({ data, sourceLabel });
        return;
      }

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

      if (
        controller.signal.aborted ||
        generationRequestIdRef.current !== requestId
      ) {
        return;
      }

      setGeneratedOutput(data);

      if (!hasUsableWorkspaceResult(data)) {
        showToast({
          title: 'Empty response',
          message: 'The AI service returned no usable content for this request.',
          variant: 'info',
        });
      }
    } catch (err) {
      if (isAiRequestCanceled(err) || controller.signal.aborted) return;
      if (generationRequestIdRef.current !== requestId) return;
      if (err?.response?.status === 401) return;
      if (isAiLockedError(err)) {
        handleAiLocked(err?.response?.data?.detail);
      }

      const message = extractAiApiError(
        err,
        selectedTool === 'action_items'
          ? 'Unable to extract action items right now.'
          : 'Unable to generate AI content right now.'
      );
      setApiError(message);
      showToast({
        title:
          selectedTool === 'action_items'
            ? 'Extraction failed'
            : 'Generation failed',
        message,
        variant: 'error',
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      if (generationRequestIdRef.current === requestId) {
        isGeneratingRef.current = false;
        setIsGenerating(false);
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    runGeneration();
  };

  const handleCancelGeneration = () => {
    generationRequestIdRef.current += 1;
    abortInFlight();
    isGeneratingRef.current = false;
    setIsGenerating(false);
  };

  const handleSelectTool = (nextTool) => {
    if (isGenerating) return;
    setSelectedTool(nextTool);
    setSearchParams({ tool: nextTool }, { replace: true });
    setValidationError('');
    setApiError('');
  };

  const hasPreservedResult =
    selectedTool === 'action_items'
      ? Boolean(extractedActionResult)
      : Boolean(generatedOutput);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <header className="border-b border-border pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="type-eyebrow text-ink-muted">
            Studio AI
          </p>
          <h1 className="type-page-title text-ink">
            AI Workspace
          </h1>
          <p className="type-body-sm text-ink-secondary max-w-2xl">
            Ask grounded questions across your audio library, search by meaning,
            or turn notes and transcripts into summaries, quizzes, and tasks.
          </p>
        </div>

        <Badge variant="ai" dot className="shrink-0 self-start sm:self-auto">
          <span>{ALL_WORKSPACE_TOOLS.length} AI tools</span>
        </Badge>
      </header>

      {aiAccess.loading ? (
        <Card padding="lg" className="space-y-4">
          <Skeleton className="h-5 w-44" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-40 w-full" />
        </Card>
      ) : !aiAccess.unlocked ? (
        <AiLockedState mode={aiAccess.mode} reason={aiAccess.reason} />
      ) : (
        <>
          {/* 1. Tool Selector (Knowledge Discovery + Content Generators) */}
      <Card
        as="section"
        padding="md"
        aria-label="AI Workspace tool selector"
        className="space-y-4"
      >
        <fieldset disabled={isGenerating} className="space-y-2.5">
          <legend className="type-eyebrow text-ink-muted">
            Knowledge Discovery
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DISCOVERY_TOOLS.map((toolOption) => {
              const Icon = TOOL_ICONS[toolOption.value] || BookOpen;
              const isSelected = selectedTool === toolOption.value;
              return (
                <button
                  key={toolOption.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectTool(toolOption.value)}
                  className={[
                    'group text-left rounded-xl border px-3.5 py-2.5 transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                    'disabled:opacity-60 disabled:cursor-not-allowed',
                    isSelected
                      ? 'bg-ai-soft bg-[image:var(--gradient-selected)] border-accent/45 text-ink shadow-xs'
                      : 'bg-surface border-border text-ink hover:bg-sunken/60 hover:border-border-strong',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={[
                        'w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
                        isSelected
                          ? 'bg-surface border-accent/35 text-accent'
                          : 'bg-surface border-border text-ink-secondary',
                      ].join(' ')}
                    >
                      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-semibold text-ink leading-tight">
                        {toolOption.label}
                      </span>
                      <span className="block text-xs text-ink-secondary truncate mt-0.5">
                        {toolOption.description}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset
          disabled={isGenerating}
          className="space-y-2.5 pt-3.5 border-t border-border"
        >
          <legend className="type-eyebrow text-ink-muted">
            Generate &amp; Extract
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {GENERATOR_TOOLS.map((toolOption) => {
              const Icon = TOOL_ICONS[toolOption.value] || BookOpen;
              const isSelected = selectedTool === toolOption.value;
              return (
                <button
                  key={toolOption.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectTool(toolOption.value)}
                  className={[
                    'group text-left rounded-xl border px-3 py-2.5 transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer',
                    'disabled:opacity-60 disabled:cursor-not-allowed',
                    isSelected
                      ? 'bg-ai-soft bg-[image:var(--gradient-selected)] border-accent/45 text-ink shadow-xs'
                      : 'bg-surface border-border text-ink hover:bg-sunken/60 hover:border-border-strong',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={[
                        'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0',
                        isSelected
                          ? 'bg-surface border-accent/35 text-accent'
                          : 'bg-surface border-border text-ink-secondary',
                      ].join(' ')}
                    >
                      <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-semibold text-ink leading-tight">
                        {toolOption.label}
                      </span>
                      <span className="block text-xs text-ink-secondary truncate mt-0.5">
                        {toolOption.description}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>
      </Card>

      {selectedTool === 'ask' ? (
        <AskRecordingsPanel
          notesById={notesById}
          recordingsById={recordingsById}
          onAiLocked={handleAiLocked}
        />
      ) : selectedTool === 'semantic' ? (
        <SemanticSearchPanel
          notesById={notesById}
          recordingsById={recordingsById}
          onAiLocked={handleAiLocked}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card
            as="form"
            padding="md"
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-5 space-y-5"
          >

        {/* Action Items Source Selector */}
        {selectedTool === 'action_items' ? (
          <div className="space-y-4">
            <fieldset disabled={isGenerating} className="space-y-2">
              <legend className="text-sm font-medium text-ink">
                Extraction source
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {ACTION_SOURCE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const selected = actionSourceType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setActionSourceType(option.value);
                        setValidationError('');
                        setApiError('');
                      }}
                      className={[
                        'rounded-lg border px-3 py-2.5 text-left flex items-center gap-2 transition-[color,background-color,border-color] duration-150 cursor-pointer',
                        selected
                          ? 'bg-accent-soft border-accent text-ink font-medium'
                          : 'bg-surface border-border text-ink hover:bg-sunken/70',
                      ].join(' ')}
                    >
                      <Icon
                        size={15}
                        strokeWidth={1.75}
                        className={selected ? 'text-accent' : 'text-ink-secondary'}
                        aria-hidden="true"
                      />
                      <span className="text-sm">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {actionSourceType === 'note' ? (
              <Select
                id="action-items-note-select"
                label="Choose a saved note"
                value={selectedNoteId}
                disabled={isGenerating || catalogLoading}
                onChange={(e) => {
                  setSelectedNoteId(e.target.value);
                  if (validationError) setValidationError('');
                  if (apiError) setApiError('');
                }}
                error={validationError}
                hint="Extracted tasks keep their link to the selected note."
              >
                {notesCatalog.length === 0 ? (
                  <option value="">
                    {catalogLoading ? 'Loading notes…' : 'No notes found'}
                  </option>
                ) : (
                  notesCatalog.map((note) => (
                    <option key={note.id} value={String(note.id)}>
                      {note.title || `Note #${note.id}`}
                    </option>
                  ))
                )}
              </Select>
            ) : null}

            {actionSourceType === 'recording' ? (
              <Select
                id="action-items-recording-select"
                label="Choose a recording"
                value={selectedRecordingId}
                disabled={isGenerating || catalogLoading}
                onChange={(e) => {
                  setSelectedRecordingId(e.target.value);
                  if (validationError) setValidationError('');
                  if (apiError) setApiError('');
                }}
                error={validationError}
                hint="Requires a completed transcription; preserves source recording and transcript timestamps."
              >
                {recordingsCatalog.length === 0 ? (
                  <option value="">
                    {catalogLoading
                      ? 'Loading recordings…'
                      : 'No recordings found'}
                  </option>
                ) : (
                  recordingsCatalog.map((rec) => (
                    <option key={rec.id} value={String(rec.id)}>
                      {rec.title || `Recording #${rec.id}`}
                    </option>
                  ))
                )}
              </Select>
            ) : null}
          </div>
        ) : null}

        {/* 2. Source Text Input */}
        {showSourceTextarea ? (
          <div className="space-y-2">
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
                  : selectedTool === 'action_items'
                  ? `Action item extraction accepts up to ${MAX_ACTION_ITEM_TEXT_LENGTH.toLocaleString()} characters.`
                  : `Active tool: ${activeToolMeta?.label || selectedTool} · Up to ${MAX_WORKSPACE_TEXT_LENGTH.toLocaleString()} characters.`}
              </span>
              <span
                className={[
                  'tabular-nums type-caption',
                  isOverLimit ? 'text-danger-ink' : 'text-ink-muted',
                ].join(' ')}
              >
                {text.length.toLocaleString()} / {maxCharsForTool.toLocaleString()}
                {trimmedLength === 0 && text.length > 0
                  ? ' (whitespace only)'
                  : ''}
              </span>
            </div>
          </div>
        ) : null}

        {/* 3. Tool-Specific Options (for the 6 /ai-workspace/generate tools) */}
        {selectedTool !== 'action_items' ? (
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
                          <div className="text-sm font-medium">
                            {option.label}
                          </div>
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
                <Select
                  id="ai-workspace-source-lang"
                  label="Source language"
                  value={sourceLanguage}
                  disabled={isGenerating}
                  onChange={(e) => {
                    setSourceLanguage(e.target.value);
                    if (validationError) setValidationError('');
                    if (apiError) setApiError('');
                  }}
                >
                  <option value="">Auto-detect language</option>
                  {WORKSPACE_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} ({lang.nativeLabel})
                    </option>
                  ))}
                </Select>

                <Select
                  id="ai-workspace-target-lang"
                  label="Target language"
                  value={targetLanguage}
                  disabled={isGenerating}
                  onChange={(e) => {
                    setTargetLanguage(e.target.value);
                    if (validationError) setValidationError('');
                    if (apiError) setApiError('');
                  }}
                >
                  {WORKSPACE_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label} ({lang.nativeLabel})
                    </option>
                  ))}
                </Select>

                {sameLanguageError ? (
                  <p
                    role="alert"
                    className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-danger-ink"
                  >
                    <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{sameLanguageError}</span>
                  </p>
                ) : null}
              </div>
            ) : null}

            {selectedTool === 'questions' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Select
                  id="ai-workspace-qtype"
                  label="Question type"
                  value={questionType}
                  disabled={isGenerating}
                  onChange={(e) => setQuestionType(e.target.value)}
                >
                  {QUESTION_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

                <Select
                  id="ai-workspace-difficulty"
                  label="Difficulty"
                  value={difficulty}
                  disabled={isGenerating}
                  onChange={(e) => setDifficulty(e.target.value)}
                >
                  {QUESTION_DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>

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

            {selectedTool !== 'translation' ? (
              <fieldset disabled={isGenerating} className="space-y-2">
                <legend className="text-sm font-medium text-ink">
                  Output language
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-w-md">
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
        ) : null}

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
            className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger-ink"
          >
            <AlertCircle
              size={16}
              strokeWidth={1.75}
              className="shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              {apiError}
              {hasPreservedResult
                ? ' Your previous generated output has been preserved.'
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
            variant="ai"
            leftIcon={selectedTool === 'action_items' ? CheckSquare : Sparkles}
            loading={isGenerating}
            disabled={isOverLimit || Boolean(sameLanguageError)}
          >
            {isGenerating
              ? selectedTool === 'action_items'
                ? 'Extracting…'
                : 'Generating…'
              : TOOL_ACTION_LABELS[selectedTool] || 'Generate'}
          </Button>
        </div>
          </Card>

          <div className="lg:col-span-7 space-y-5">
            {isGenerating ? (
              <Card variant="ai" padding="lg" className="space-y-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-ink">
                  <Loader2
                    size={17}
                    strokeWidth={2}
                    className="animate-spin text-ai shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Generating {activeToolMeta?.label || selectedTool}…
                  </span>
                </div>
                <div className="space-y-2">
                  <div className="h-3.5 w-3/4 rounded bg-sunken animate-pulse" />
                  <div className="h-3.5 w-full rounded bg-sunken animate-pulse" />
                  <div className="h-3.5 w-5/6 rounded bg-sunken animate-pulse" />
                </div>
              </Card>
            ) : selectedTool === 'action_items' && extractedActionResult ? (
              <ExtractedActionItemsList
                extractionResult={extractedActionResult.data}
                sourceLabel={extractedActionResult.sourceLabel}
                notesCatalog={notesCatalog}
                recordingsCatalog={recordingsCatalog}
                onItemSaved={(saved) =>
                  setSavedActionItems((prev) => [
                    saved,
                    ...prev.filter((item) => item.id !== saved.id),
                  ])
                }
                onRetry={runGeneration}
              />
            ) : selectedTool !== 'action_items' && generatedOutput ? (
              <AiWorkspaceResult output={generatedOutput} onRetry={runGeneration} />
            ) : (
              <Card variant="ai" padding="lg" className="space-y-3">
                <Badge variant="ai" dot>
                  AI Studio Output
                </Badge>
                <h2 className="font-sans text-lg font-semibold text-ink">
                  {activeToolMeta?.label || 'Generate output'}
                </h2>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  Add source content or pick a note/recording on the left, adjust any
                  options, then click{' '}
                  <strong className="font-medium text-ink">
                    {TOOL_ACTION_LABELS[selectedTool] || 'Generate'}
                  </strong>{' '}
                  to preview, copy, or save your structured AI result here.
                </p>
              </Card>
            )}
          </div>
        </div>
      )}
        </>
      )}

      {/* Persistent Saved Action Items Section */}
      <SavedActionItemsSection
        items={savedActionItems}
        loading={savedItemsLoading}
        error={savedItemsError}
        notesById={notesById}
        recordingsById={recordingsById}
        onRefresh={() => loadSavedActionItems()}
        onStatusUpdated={(updated) =>
          setSavedActionItems((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          )
        }
        onDeleted={(removedId) =>
          setSavedActionItems((prev) =>
            prev.filter((item) => item.id !== removedId)
          )
        }
      />
    </div>
  );
}
