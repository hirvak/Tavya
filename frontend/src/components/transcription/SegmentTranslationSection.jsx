import {
  AlertCircle,
  Download,
  Languages,
  RefreshCw,
} from 'lucide-react';
import { TRANSLATION_TARGET_LANGUAGES } from '../../lib/audio';
import Badge from '../ui/Badge';
import Button from '../ui/Button';

const DISPLAY_MODES = [
  { value: 'both', label: 'Bilingual' },
  { value: 'translated', label: 'Translated only' },
  { value: 'original', label: 'Original only' },
];

export default function SegmentTranslationSection({
  selectedTargetLanguage,
  activeTranslation,
  isNotYetTranslated,
  isLoadingCached,
  isTranslating,
  translationError,
  displayMode,
  hasSegments,
  exportingKey,
  onSelectLanguage,
  onTranslate,
  onChangeDisplayMode,
  onExportTranslated,
}) {
  const isBusy = isLoadingCached || isTranslating;
  const hasCompleteTranslation = Boolean(
    activeTranslation &&
      activeTranslation.total_segment_count > 0 &&
      activeTranslation.translated_segment_count >=
        activeTranslation.total_segment_count
  );

  return (
    <div className="bg-sunken/70 border border-border rounded-2xl p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-sage-soft border border-sage-border text-sage flex items-center justify-center shrink-0">
            <Languages size={16} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              Segment-aligned translation
            </h3>
            <p className="text-xs text-ink-secondary">
              Translate timestamped segments while keeping playback timestamps intact.
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Target translation language"
          className="inline-flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            disabled={isTranslating}
            onClick={() => onSelectLanguage('')}
            className={[
              'px-2.5 py-1 rounded-lg text-xs font-medium border transition-[color,background-color,border-color] duration-150 cursor-pointer disabled:opacity-50',
              !selectedTargetLanguage
                ? 'bg-surface text-ink border-border shadow-xs'
                : 'bg-transparent text-ink-secondary border-transparent hover:bg-surface/70 hover:text-ink',
            ].join(' ')}
          >
            Off
          </button>

          {TRANSLATION_TARGET_LANGUAGES.map((lang) => {
            const isActive = selectedTargetLanguage === lang.value;
            return (
              <button
                key={lang.value}
                type="button"
                disabled={isTranslating}
                onClick={() => onSelectLanguage(lang.value)}
                className={[
                  'px-2.5 py-1 rounded-lg text-xs font-medium border transition-[color,background-color,border-color] duration-150 cursor-pointer disabled:opacity-50',
                  isActive
                    ? 'bg-accent text-on-accent border-transparent'
                    : 'bg-surface text-ink-secondary border-border hover:text-ink hover:bg-elevated',
                ].join(' ')}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>

      {selectedTargetLanguage ? (
        <div className="pt-2 border-t border-border/70 space-y-3">
          {!hasSegments ? (
            <p className="text-xs text-ink-muted">
              No timestamped segments are available to translate.
            </p>
          ) : isLoadingCached ? (
            <p className="text-xs text-ink-secondary">
              Checking saved translations…
            </p>
          ) : (
            <>
              {translationError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 flex items-start gap-2 text-xs text-danger"
                >
                  <AlertCircle
                    size={15}
                    strokeWidth={1.75}
                    className="shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{translationError}</span>
                </div>
              ) : null}

              {activeTranslation ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="sage">
                      {activeTranslation.translated_segment_count} /{' '}
                      {activeTranslation.total_segment_count} segments translated
                    </Badge>
                    {activeTranslation.cached_segment_count > 0 ? (
                      <Badge variant="neutral">
                        {activeTranslation.cached_segment_count} cached
                      </Badge>
                    ) : null}

                    <div
                      role="group"
                      aria-label="Transcript translation display mode"
                      className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5"
                    >
                      {DISPLAY_MODES.map((mode) => (
                        <button
                          key={mode.value}
                          type="button"
                          onClick={() => onChangeDisplayMode(mode.value)}
                          className={[
                            'px-2 py-0.5 rounded-md text-[11px] font-medium transition-[color,background-color] duration-150 cursor-pointer',
                            displayMode === mode.value
                              ? 'bg-accent-soft text-accent-hover'
                              : 'text-ink-secondary hover:text-ink',
                          ].join(' ')}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!hasCompleteTranslation ? (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={Languages}
                        loading={isTranslating}
                        disabled={isBusy}
                        onClick={() => onTranslate({ forceRefresh: false })}
                      >
                        Translate missing
                      </Button>
                    ) : null}

                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={RefreshCw}
                      loading={isTranslating}
                      disabled={isBusy}
                      onClick={() => onTranslate({ forceRefresh: true })}
                    >
                      Re-translate
                    </Button>

                    {['txt', 'srt', 'vtt'].map((fmt) => {
                      const key = `${selectedTargetLanguage}:${fmt}`;
                      return (
                        <Button
                          key={fmt}
                          variant="secondary"
                          size="sm"
                          leftIcon={Download}
                          loading={exportingKey === key}
                          disabled={
                            !hasCompleteTranslation ||
                            (exportingKey !== null && exportingKey !== key)
                          }
                          title={
                            hasCompleteTranslation
                              ? `Download translated ${fmt.toUpperCase()}`
                              : 'All segments must be translated before exporting'
                          }
                          onClick={() =>
                            onExportTranslated(fmt, selectedTargetLanguage)
                          }
                        >
                          {fmt.toUpperCase()}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-ink-secondary">
                    {isNotYetTranslated
                      ? 'No saved translation for this language yet.'
                      : 'Generate segment-aligned translation for this language.'}
                  </p>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={Languages}
                    loading={isTranslating}
                    disabled={isBusy || !hasSegments}
                    onClick={() => onTranslate({ forceRefresh: false })}
                  >
                    Translate segments
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
