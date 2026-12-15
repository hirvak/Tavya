import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Download,
  Eraser,
  Languages,
  Loader2,
  RefreshCw,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { fetchRecordingAudioBlob } from '../api/recordings';
import {
  MAX_TTS_TEXT_LENGTH,
  SOURCE_LANGUAGE_OPTIONS,
  fetchTTSVoices,
  formatTTSLanguage,
  synthesizeSpeech,
} from '../api/tts';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Input, { Textarea } from '../components/ui/Input';
import Skeleton from '../components/ui/Skeleton';
import { useToast } from '../components/ui/Toast';
import { formatDurationMs } from '../lib/audio';

function buildMp3Filename(title, recordingId) {
  const safeTitle = (title || '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+|[._]+$/g, '');
  return `${safeTitle || `speech_${recordingId}`}.mp3`;
}

function extractErrorMessage(err, fallback) {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  return fallback;
}

export default function TextToSpeech() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();

  // Voice catalog state
  const [voices, setVoices] = useState([]);
  const [voicesLoading, setVoicesLoading] = useState(true);
  const [voicesError, setVoicesError] = useState('');

  // Form inputs
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState(''); // '' => Auto-detect (null)
  const [selectedLocale, setSelectedLocale] = useState('');
  const [selectedVoiceName, setSelectedVoiceName] = useState('');

  // Generation & audio preview state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generatedResult, setGeneratedResult] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState('');

  const isSubmittingRef = useRef(false);
  const audioObjectUrlRef = useRef(null);
  const prefillAppliedRef = useRef('');

  const revokeAudioUrl = useCallback(() => {
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
  }, []);

  // Apply optional prefill passed from NoteDetail ("Convert to Speech")
  useEffect(() => {
    const prefillText = location.state?.prefillText;
    const prefillTitle = location.state?.prefillTitle;
    if (typeof prefillText !== 'string' || !prefillText) return;

    const key = `${location.key}:${prefillText.length}:${prefillTitle || ''}`;
    if (prefillAppliedRef.current === key) return;
    prefillAppliedRef.current = key;

    setText(prefillText);
    if (typeof prefillTitle === 'string' && prefillTitle.trim()) {
      setTitle(prefillTitle.trim().slice(0, 255));
    }
    setGenerateError('');
  }, [location.key, location.state]);

  // Cleanup ObjectURL on unmount
  useEffect(() => {
    return () => {
      revokeAudioUrl();
    };
  }, [revokeAudioUrl]);

  const loadVoices = useCallback(async (signal) => {
    setVoicesLoading(true);
    setVoicesError('');

    try {
      const list = await fetchTTSVoices({ signal });
      if (signal?.aborted) return;

      setVoices(list);
      if (list.length > 0) {
        const defaultVoice = list.find((v) => v.is_default) || list[0];
        setSelectedLocale(defaultVoice.locale);
        setSelectedVoiceName(defaultVoice.voice_name);
      } else {
        setSelectedLocale('');
        setSelectedVoiceName('');
      }
    } catch (err) {
      if (signal?.aborted) return;
      if (err?.response?.status === 401) return;
      setVoicesError(
        extractErrorMessage(err, 'Unable to load available voices right now.')
      );
    } finally {
      if (!signal?.aborted) {
        setVoicesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadVoices(controller.signal);
    return () => controller.abort();
  }, [loadVoices]);

  // Unique target output languages in backend order
  const outputLanguages = useMemo(() => {
    const seen = new Map();
    for (const voice of voices) {
      if (!seen.has(voice.locale)) {
        seen.set(voice.locale, {
          locale: voice.locale,
          language: voice.language,
          targetCode: voice.locale.split('-')[0].toLowerCase(),
        });
      }
    }
    return Array.from(seen.values());
  }, [voices]);

  const voicesForLocale = useMemo(
    () => voices.filter((voice) => voice.locale === selectedLocale),
    [voices, selectedLocale]
  );

  const activeVoice = useMemo(
    () => voices.find((v) => v.voice_name === selectedVoiceName) || null,
    [voices, selectedVoiceName]
  );

  const handleOutputLanguageChange = (nextLocale) => {
    if (isGenerating || nextLocale === selectedLocale) return;
    setSelectedLocale(nextLocale);

    const matching = voices.filter((voice) => voice.locale === nextLocale);
    const defaultForLocale =
      matching.find((voice) => voice.is_default) || matching[0] || null;
    setSelectedVoiceName(defaultForLocale ? defaultForLocale.voice_name : '');
  };

  const loadGeneratedAudio = useCallback(
    async (recordingId, signal) => {
      revokeAudioUrl();
      setAudioUrl('');
      setAudioError('');
      setAudioLoading(true);

      try {
        const blob = await fetchRecordingAudioBlob(recordingId, { signal });
        if (signal?.aborted) return;
        const url = URL.createObjectURL(blob);
        audioObjectUrlRef.current = url;
        setAudioUrl(url);
      } catch (err) {
        if (signal?.aborted) return;
        if (err?.response?.status === 401) return;
        setAudioError(
          extractErrorMessage(err, 'Unable to load generated audio preview.')
        );
      } finally {
        if (!signal?.aborted) {
          setAudioLoading(false);
        }
      }
    },
    [revokeAudioUrl]
  );

  const trimmedText = text.trim();
  const isWhitespaceOnly = text.length > 0 && trimmedText.length === 0;
  const isOverLimit = text.length > MAX_TTS_TEXT_LENGTH;
  const isTitleTooLong = title.trim().length > 255;

  let textValidationError = '';
  if (isWhitespaceOnly) {
    textValidationError = 'Please enter some text rather than only spaces.';
  } else if (isOverLimit) {
    textValidationError = `Text exceeds the ${MAX_TTS_TEXT_LENGTH.toLocaleString()}-character maximum limit.`;
  }

  const targetCode = selectedLocale
    ? selectedLocale.split('-')[0].toLowerCase()
    : '';
  const isTranslationSelected =
    Boolean(targetCode) && (!sourceLanguage || sourceLanguage !== targetCode);

  const canSubmit =
    !isGenerating &&
    !voicesLoading &&
    !voicesError &&
    trimmedText.length > 0 &&
    !isOverLimit &&
    !isTitleTooLong &&
    Boolean(selectedVoiceName);

  const handleGenerate = async (event) => {
    if (event) event.preventDefault();
    if (isSubmittingRef.current || !canSubmit || !activeVoice) return;

    isSubmittingRef.current = true;
    setIsGenerating(true);
    setGenerateError('');
    setAudioError('');

    const voiceSnapshot = { ...activeVoice };
    const usedAutoDetect = sourceLanguage === '';

    try {
      const recording = await synthesizeSpeech({
        text,
        sourceLanguage: sourceLanguage || null,
        voiceName: voiceSnapshot.voice_name,
        title,
      });

      setGeneratedResult({
        recording,
        voice: voiceSnapshot,
        usedAutoDetect,
      });

      showToast({
        title: 'Speech generated',
        message: `'${recording.title}' was saved to your Audio Library.`,
        variant: 'success',
      });

      await loadGeneratedAudio(recording.id);
    } catch (err) {
      if (err?.response?.status === 401) return;
      const message = extractErrorMessage(
        err,
        'Could not translate or generate speech right now. Please try again.'
      );
      setGenerateError(message);
      showToast({
        title: 'Speech generation failed',
        message,
        variant: 'error',
      });
    } finally {
      isSubmittingRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleClearText = () => {
    if (isGenerating) return;
    setText('');
    setGenerateError('');
  };

  const handleDownload = () => {
    if (!audioUrl || !generatedResult?.recording) return;
    const filename = buildMp3Filename(
      generatedResult.recording.title,
      generatedResult.recording.id
    );

    const anchor = document.createElement('a');
    anchor.href = audioUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    showToast({
      title: 'Download started',
      message: `Saved as ${filename}`,
      variant: 'success',
    });
  };

  const workflowSummary = useMemo(() => {
    if (!activeVoice || !targetCode) return '';
    const targetName = formatTTSLanguage(targetCode);
    if (!sourceLanguage) {
      return `Auto-detects input language, translates to ${targetName} when needed, and generates speech with ${activeVoice.display_name}.`;
    }
    const sourceName = formatTTSLanguage(sourceLanguage);
    if (sourceLanguage === targetCode) {
      return `Input and output are both ${targetName} — speaks directly with ${activeVoice.display_name}.`;
    }
    return `Translates ${sourceName} → ${targetName} and generates speech with ${activeVoice.display_name}.`;
  }, [activeVoice, sourceLanguage, targetCode]);

  return (
    <div className="max-w-[840px] mx-auto space-y-6">
      <header className="rounded-2xl bg-surface border border-border px-5 py-5 sm:px-7 sm:py-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            Audio Studio
          </p>
          <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink tracking-tight leading-tight">
            Text to Speech
          </h1>
          <p className="text-sm text-ink-secondary max-w-xl">
            Translate text across English, Hindi, and Gujarati, synthesize
            natural Azure Neural speech, and save the MP3 to your Audio Library.
          </p>
        </div>

        <Badge variant="sage" className="self-start sm:self-auto shrink-0">
          <Languages size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>Translate + MP3</span>
        </Badge>
      </header>

      <form
        onSubmit={handleGenerate}
        className="bg-surface border border-border rounded-2xl p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-6"
      >
        {/* Text Editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="tts-text-input"
              className="text-sm font-medium text-ink select-none"
            >
              Original text
            </label>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={Eraser}
              onClick={handleClearText}
              disabled={!text || isGenerating}
            >
              Clear text
            </Button>
          </div>

          <Textarea
            id="tts-text-input"
            rows={7}
            value={text}
            placeholder="Type or paste text in English, Hindi, or Gujarati to translate and speak aloud..."
            onChange={(e) => {
              setText(e.target.value);
              if (generateError) setGenerateError('');
            }}
            error={textValidationError}
            disabled={isGenerating}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">
              Plain text only · Automatically translated into your selected
              output voice language
            </span>
            <span
              className={[
                'font-mono tabular-nums',
                isOverLimit ? 'text-danger font-medium' : 'text-ink-muted',
              ].join(' ')}
            >
              {text.length.toLocaleString()} /{' '}
              {MAX_TTS_TEXT_LENGTH.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Language & Voice Selection */}
        {voicesLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading voices"
            className="space-y-4 pt-2 border-t border-border"
          >
            <Skeleton className="h-5 w-36" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
            <Skeleton className="h-5 w-36" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
            <Skeleton className="h-5 w-28" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-16 w-full rounded-xl" />
            </div>
          </div>
        ) : voicesError ? (
          <div
            role="alert"
            className="bg-danger/10 border border-danger/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                className="text-danger shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-ink">
                  Could not load voices
                </p>
                <p className="text-xs text-danger">{voicesError}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={RefreshCw}
              onClick={() => loadVoices()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <div className="space-y-5 pt-2 border-t border-border">
            {/* Input (Source) Language Selector */}
            <fieldset className="space-y-2.5" disabled={isGenerating}>
              <legend className="text-sm font-medium text-ink">
                Input language (Source)
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {SOURCE_LANGUAGE_OPTIONS.map((opt) => {
                  const isSelected = opt.value === sourceLanguage;
                  return (
                    <button
                      key={opt.value || 'auto'}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSourceLanguage(opt.value)}
                      className={[
                        'px-3.5 py-2.5 rounded-xl border text-left transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out cursor-pointer',
                        'disabled:opacity-60 disabled:cursor-not-allowed',
                        isSelected
                          ? 'bg-accent-soft border-accent text-ink shadow-[var(--shadow-card)]'
                          : 'bg-sunken/55 border-border text-ink-secondary hover:border-ink-muted hover:text-ink',
                      ].join(' ')}
                    >
                      <span className="block text-sm font-medium leading-snug">
                        {opt.label}
                      </span>
                      <span className="block font-mono text-[11px] text-ink-muted mt-0.5">
                        {opt.codeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Output (Target) Language Selector */}
            <fieldset className="space-y-2.5" disabled={isGenerating}>
              <legend className="text-sm font-medium text-ink">
                Output language (Target speech)
              </legend>
              {outputLanguages.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  No output languages are currently available.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {outputLanguages.map((lang) => {
                    const isSelected = lang.locale === selectedLocale;
                    return (
                      <button
                        key={lang.locale}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleOutputLanguageChange(lang.locale)}
                        className={[
                          'px-3.5 py-2.5 rounded-xl border text-left transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out cursor-pointer',
                          'disabled:opacity-60 disabled:cursor-not-allowed',
                          isSelected
                            ? 'bg-accent-soft border-accent text-ink shadow-[var(--shadow-card)]'
                            : 'bg-sunken/55 border-border text-ink-secondary hover:border-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        <span className="block text-sm font-medium leading-snug">
                          {lang.language}
                        </span>
                        <span className="block font-mono text-[11px] text-ink-muted mt-0.5">
                          {lang.locale}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>

            {/* Voice Selector */}
            <fieldset className="space-y-2.5" disabled={isGenerating}>
              <legend className="text-sm font-medium text-ink">Voice</legend>
              {voicesForLocale.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  No voices are available for the selected output language.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {voicesForLocale.map((voice) => {
                    const isSelected = voice.voice_name === selectedVoiceName;
                    return (
                      <label
                        key={voice.voice_name}
                        className={[
                          'flex items-start gap-3 p-3.5 rounded-xl border transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out',
                          isGenerating
                            ? 'opacity-60 cursor-not-allowed'
                            : 'cursor-pointer',
                          isSelected
                            ? 'bg-accent-soft border-accent shadow-[var(--shadow-card)]'
                            : 'bg-surface border-border hover:border-ink-muted',
                        ].join(' ')}
                      >
                        <input
                          type="radio"
                          name="tts-voice"
                          value={voice.voice_name}
                          checked={isSelected}
                          onChange={() =>
                            setSelectedVoiceName(voice.voice_name)
                          }
                          disabled={isGenerating}
                          className="mt-1 accent-accent cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-ink">
                              {voice.display_name}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Badge variant="neutral">{voice.gender}</Badge>
                              {voice.is_default ? (
                                <Badge variant="sage">Default</Badge>
                              ) : null}
                            </div>
                          </div>
                          <p className="font-mono text-[11px] text-ink-muted mt-1 truncate">
                            {voice.voice_name}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </div>
        )}

        {/* Optional Title */}
        <Input
          label="Recording title (optional)"
          value={title}
          maxLength={255}
          placeholder="Defaults to Text to Speech if left blank"
          onChange={(e) => setTitle(e.target.value)}
          error={
            isTitleTooLong
              ? 'Title must be 255 characters or less.'
              : undefined
          }
          disabled={isGenerating}
        />

        {/* Generation Error */}
        {generateError ? (
          <div
            role="alert"
            className="bg-danger/10 border border-danger/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                size={18}
                strokeWidth={1.75}
                className="text-danger shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-sm text-danger">{generateError}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={RotateCcw}
              disabled={!canSubmit}
              onClick={handleGenerate}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {/* Generating Status & Submit */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="min-h-[20px]">
            {isGenerating ? (
              <p
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-2 text-sm text-ink-secondary"
              >
                <Loader2
                  size={16}
                  strokeWidth={1.75}
                  className="animate-spin text-accent shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {isTranslationSelected
                    ? 'Translating and generating your speech...'
                    : 'Generating your speech...'}
                </span>
              </p>
            ) : workflowSummary ? (
              <p className="text-xs text-ink-muted">{workflowSummary}</p>
            ) : null}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            leftIcon={Volume2}
            loading={isGenerating}
            disabled={!canSubmit}
            className="shrink-0"
          >
            {isGenerating ? 'Generating Speech...' : 'Generate Speech'}
          </Button>
        </div>
      </form>

      {/* Generated Result Preview & Translation Output Card */}
      {generatedResult?.recording ? (
        <section
          aria-label="Generated speech preview"
          className="bg-surface border border-border rounded-2xl p-5 sm:p-7 shadow-[var(--shadow-card)] space-y-5 animate-studio-fade"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2
                size={18}
                strokeWidth={1.75}
                className="text-success shrink-0 mt-1"
                aria-hidden="true"
              />
              <div className="space-y-1 min-w-0">
                <h2 className="font-serif text-xl font-semibold text-ink break-words">
                  {generatedResult.recording.title}
                </h2>
                <p className="text-xs text-ink-secondary">
                  Generated and saved to your Audio Library.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">Text to Speech</Badge>
              <Badge variant="neutral">
                {generatedResult.voice.language} ·{' '}
                {generatedResult.voice.display_name} (
                {generatedResult.voice.gender})
              </Badge>
              <Badge variant="neutral">
                {formatDurationMs(
                  Math.round((generatedResult.recording.duration || 0) * 1000)
                )}
              </Badge>
            </div>
          </div>

          {/* Translation Details from Backend Response */}
          <div
            aria-label="Translation details"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
              <Languages
                size={15}
                strokeWidth={1.75}
                className="text-accent shrink-0"
                aria-hidden="true"
              />
              <span className="font-medium text-ink">
                {formatTTSLanguage(
                  generatedResult.recording.source_language,
                  'Detected'
                )}
                {generatedResult.usedAutoDetect ? ' (Auto-detected)' : ''}
              </span>
              <ArrowRight
                size={14}
                strokeWidth={1.75}
                className="text-ink-muted shrink-0"
                aria-hidden="true"
              />
              <span className="font-medium text-ink">
                {formatTTSLanguage(generatedResult.recording.target_language)}
              </span>
              <span className="font-mono text-[11px] text-ink-muted">
                ({generatedResult.recording.voice_name})
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="bg-sunken/70 border border-border rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Original text
                  </span>
                  <Badge variant="neutral">
                    {formatTTSLanguage(
                      generatedResult.recording.source_language,
                      'Auto'
                    )}
                  </Badge>
                </div>
                <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
                  {generatedResult.recording.original_text}
                </p>
              </div>

              <div className="bg-sunken/70 border border-border rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Translated text
                  </span>
                  <Badge variant="sage">
                    {formatTTSLanguage(
                      generatedResult.recording.target_language
                    )}
                  </Badge>
                </div>
                <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap break-words">
                  {generatedResult.recording.translated_text}
                </p>
              </div>
            </div>
          </div>

          {audioLoading ? (
            <div className="flex items-center gap-2.5 text-sm text-ink-secondary py-2">
              <Loader2
                size={18}
                strokeWidth={1.75}
                className="animate-spin text-accent"
                aria-hidden="true"
              />
              <span>Loading audio player...</span>
            </div>
          ) : audioError ? (
            <div
              role="alert"
              className="bg-danger/10 border border-danger/30 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-sm text-danger">{audioError}</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                onClick={() => loadGeneratedAudio(generatedResult.recording.id)}
              >
                Retry Audio
              </Button>
            </div>
          ) : audioUrl ? (
            <div className="bg-sunken/70 border border-border rounded-xl p-3">
              <audio
                controls
                src={audioUrl}
                preload="metadata"
                aria-label="Generated speech audio player"
                className="w-full"
              />
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              variant="primary"
              size="md"
              rightIcon={ArrowRight}
              onClick={() =>
                navigate(`/recordings/${generatedResult.recording.id}`)
              }
            >
              Open Recording
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              leftIcon={Download}
              disabled={!audioUrl || audioLoading}
              onClick={handleDownload}
            >
              Download MP3
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="md"
              leftIcon={AudioLines}
              onClick={() => navigate('/library')}
            >
              Open in Audio Library
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
