import { useId } from 'react';
import { BRAND_NAME, BRAND_TAGLINE } from '../../lib/brand';

const TONE_TOKENS = {
  surface: {
    barStart: 'var(--color-accent)',
    barEnd: 'var(--color-ink)',
    stemStart: 'var(--color-accent-hover)',
    stemEnd: 'var(--color-accent)',
    wavePrimary: 'var(--color-ink)',
    waveAccent: 'var(--color-accent)',
    divider: 'bg-border-strong',
    wordmark: 'text-ink',
    sparkle: 'text-accent',
    tagline: 'text-ink-muted',
  },
  shell: {
    barStart: 'var(--color-shell-indicator)',
    barEnd: 'var(--color-shell-ink)',
    stemStart: 'var(--color-shell-ink)',
    stemEnd: 'var(--color-shell-indicator)',
    wavePrimary: 'var(--color-shell-ink)',
    waveAccent: 'var(--color-shell-indicator)',
    divider: 'bg-shell-border',
    wordmark: 'text-shell-ink',
    sparkle: 'text-shell-indicator',
    tagline: 'text-shell-muted',
  },
  stage: {
    barStart: 'var(--color-mint)',
    barEnd: 'var(--color-stage-ink)',
    stemStart: 'var(--color-stage-ink)',
    stemEnd: 'var(--color-mint)',
    wavePrimary: 'var(--color-stage-ink)',
    waveAccent: 'var(--color-mint)',
    divider: 'bg-stage-border',
    wordmark: 'text-stage-ink',
    sparkle: 'text-mint',
    tagline: 'text-stage-muted',
  },
};

const SIZE_MAP = {
  sm: {
    mark: 'w-8 h-6',
    divider: 'h-4',
    wordmark: 'type-brand',
    sparkle: 'w-2 h-2 -mt-0.5',
    tagline: 'type-caption mt-1',
    gap: 'gap-2',
  },
  md: {
    mark: 'w-10 h-8',
    divider: 'h-5',
    wordmark: 'type-brand',
    sparkle: 'w-2.5 h-2.5 -mt-0.5',
    tagline: 'type-caption mt-1',
    gap: 'gap-2.5',
  },
  lg: {
    mark: 'w-[54px] h-[42px] xl:w-[62px] xl:h-[48px]',
    divider: 'h-7',
    wordmark: 'type-brand-lg',
    sparkle: 'w-3.5 h-3.5 -mt-0.5',
    tagline: 'type-body-sm mt-1.5',
    gap: 'gap-3.5',
  },
};

/**
 * Tavya SVG emblem (fluid T ribbon + integrated five-bar waveform),
 * optional hairline divider, wordmark with sparkle accent, and optional tagline.
 */
export default function BrandMark({
  showLabel = true,
  showTagline = false,
  size = 'md',
  tone = 'surface',
}) {
  const uid = useId().replace(/:/g, '');
  const barGradientId = `tavya-bar-${uid}`;
  const stemGradientId = `tavya-stem-${uid}`;

  const palette = TONE_TOKENS[tone] || TONE_TOKENS.surface;
  const sizing = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <div className="inline-flex flex-col items-start select-none">
      <div className={['inline-flex items-center', sizing.gap].join(' ')}>
        <svg
          viewBox="0 0 46 36"
          fill="none"
          className={['shrink-0', sizing.mark].join(' ')}
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={barGradientId}
              x1="2"
              y1="4"
              x2="41"
              y2="11"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={palette.barStart} />
              <stop offset="100%" stopColor={palette.barEnd} />
            </linearGradient>
            <linearGradient
              id={stemGradientId}
              x1="15"
              y1="9"
              x2="14"
              y2="32"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={palette.stemStart} />
              <stop offset="100%" stopColor={palette.stemEnd} />
            </linearGradient>
          </defs>

          {/* Fluid T stem descending cleanly below crossbar center */}
          <path
            d="M14.8 9.2H21.4C20.4 17.0 19.0 24.4 17.5 31.8C15.2 31.8 13.0 31.4 11.4 30.8C13.2 24.2 14.2 16.8 14.8 9.2Z"
            fill={`url(#${stemGradientId})`}
          />

          {/* Balanced fluid T top ribbon sweeping over both arms */}
          <path
            d="M2.5 11.0C2.5 6.4 6.4 4.2 13.0 4.2H40.5C40.5 8.8 36.8 11.2 30.8 11.2H9.5C6.2 11.2 4.0 11.2 2.5 11.0Z"
            fill={`url(#${barGradientId})`}
          />

          {/* Integrated 5-bar symmetrical rounded waveform beneath right arm */}
          <rect
            x="23.2"
            y="21.5"
            width="2.6"
            height="3.0"
            rx="1.3"
            fill={palette.waveAccent}
          />
          <rect
            x="27.3"
            y="18.2"
            width="2.6"
            height="9.6"
            rx="1.3"
            fill={palette.wavePrimary}
          />
          <rect
            x="31.4"
            y="15.0"
            width="2.8"
            height="16.0"
            rx="1.4"
            fill={palette.waveAccent}
          />
          <rect
            x="35.7"
            y="18.2"
            width="2.6"
            height="9.6"
            rx="1.3"
            fill={palette.wavePrimary}
          />
          <rect
            x="39.8"
            y="21.5"
            width="2.6"
            height="3.0"
            rx="1.3"
            fill={palette.waveAccent}
          />
        </svg>

        {showLabel ? (
          <>
            <span
              aria-hidden="true"
              className={['w-px shrink-0 opacity-75', sizing.divider, palette.divider].join(' ')}
            />
            <span className="inline-flex items-start gap-0.5">
              <span className={[sizing.wordmark, palette.wordmark].join(' ')}>
                {BRAND_NAME}
              </span>
              <svg
                viewBox="0 0 12 12"
                fill="currentColor"
                className={['shrink-0', sizing.sparkle, palette.sparkle].join(' ')}
                aria-hidden="true"
              >
                <path d="M6 0.5L7.35 4.65L11.5 6L7.35 7.35L6 11.5L4.65 7.35L0.5 6L4.65 4.65Z" />
              </svg>
            </span>
          </>
        ) : null}
      </div>

      {showLabel && showTagline ? (
        <span className={[sizing.tagline, palette.tagline].join(' ')}>
          {BRAND_TAGLINE}
        </span>
      ) : null}
    </div>
  );
}
