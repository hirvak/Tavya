/**
 * Signature waveform emblem tile paired with VoiceNote Fraunces wordmark.
 */
export default function BrandMark({
  showLabel = true,
  size = 'md',
  tone = 'surface',
}) {
  const iconSize = size === 'lg' ? 'w-9 h-9' : 'w-8 h-8';
  const isShell = tone === 'shell';
  const isStage = tone === 'stage';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <span
        className={[
          'relative inline-flex items-center justify-center rounded-xl border p-1.5 shrink-0 transition-[background-color,border-color,color] duration-150',
          isShell
            ? 'bg-shell-active border-shell-border text-shell-indicator'
            : isStage
            ? 'bg-stage-active border-stage-border text-mint'
            : 'bg-accent border-accent text-on-accent shadow-[var(--shadow-card)]',
          iconSize,
        ].join(' ')}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="w-full h-full"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        >
          <line x1="4" y1="9.5" x2="4" y2="14.5" />
          <line x1="9" y1="5" x2="9" y2="19" />
          <line x1="14" y1="7.5" x2="14" y2="16.5" />
          <line x1="19" y1="10" x2="19" y2="14" />
        </svg>
        <span
          className={[
            'absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border',
            isShell
              ? 'bg-shell-indicator border-shell'
              : isStage
              ? 'bg-mint border-stage'
              : 'bg-mint border-surface',
          ].join(' ')}
        />
      </span>
      {showLabel ? (
        <span
          className={[
            'type-brand',
            isShell ? 'text-shell-ink' : isStage ? 'text-stage-ink' : 'text-ink',
          ].join(' ')}
        >
          VoiceNote
        </span>
      ) : null}
    </div>
  );
}
