/**
 * Signature waveform-bar logo mark in the primary Accent token.
 */
export default function BrandMark({ showLabel = true, size = 'md' }) {
  const iconSize = size === 'lg' ? 'w-8 h-8' : 'w-7 h-7';
  const textSize = size === 'lg' ? 'text-xl' : 'text-[19px]';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <span
        className={[
          'inline-flex items-center justify-center rounded-xl bg-accent-soft text-accent border border-accent/25 p-1.5 shadow-[var(--shadow-card)]',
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
      </span>
      {showLabel ? (
        <span
          className={[
            'font-serif font-semibold tracking-tight text-ink',
            textSize,
          ].join(' ')}
        >
          VoiceNote
        </span>
      ) : null}
    </div>
  );
}
