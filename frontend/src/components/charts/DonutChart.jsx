import { useState } from 'react';

const SLICE_COLOR_VARS = [
  'var(--color-accent)',
  'var(--color-ai)',
  'var(--color-record)',
  'var(--color-warning)',
  'var(--color-success)',
];

/**
 * Lightweight accessible SVG donut chart + interactive legend.
 * Expects `{ label, value, colorVar? }[]`.
 */
export default function DonutChart({
  data = [],
  centerLabel = 'Total',
  unit = '',
  title = 'Distribution chart',
  emptyText = 'No distribution data available yet.',
  className = '',
}) {
  const [activeIndex, setActiveIndex] = useState(null);
  const items = (Array.isArray(data) ? data : []).filter(
    (item) => typeof item?.value === 'number' && item.value > 0
  );

  const total = items.reduce((sum, item) => sum + item.value, 0);

  if (items.length === 0 || total <= 0) {
    return (
      <p className="text-xs text-ink-muted py-6 text-center">{emptyText}</p>
    );
  }

  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const r = 52;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * r;

  let cumulativeOffset = 0;
  const slices = items.map((item, idx) => {
    const fraction = item.value / total;
    const length = fraction * circumference;
    const offset = cumulativeOffset;
    cumulativeOffset += length;
    return {
      ...item,
      pct: Math.round(fraction * 100),
      length,
      offset,
      color: item.colorVar || SLICE_COLOR_VARS[idx % SLICE_COLOR_VARS.length],
    };
  });

  const activeSlice =
    activeIndex !== null && slices[activeIndex] ? slices[activeIndex] : null;

  return (
    <figure
      className={[
        'm-0 flex flex-col sm:flex-row items-center gap-5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="relative shrink-0">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={title}
        >
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="var(--color-sunken)"
            strokeWidth={strokeWidth}
          />
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {slices.map((slice, idx) => {
              const isHighlighted = activeIndex === null || activeIndex === idx;
              return (
                <circle
                  key={`${slice.label}-${idx}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${slice.label}: ${slice.value}${
                    unit ? ` ${unit}` : ''
                  } (${slice.pct}%)`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={
                    activeIndex === idx ? strokeWidth + 3 : strokeWidth
                  }
                  strokeDasharray={`${slice.length} ${circumference}`}
                  strokeDashoffset={-slice.offset}
                  strokeOpacity={isHighlighted ? 1 : 0.35}
                  className="cursor-pointer transition-[stroke-opacity,stroke-width] duration-150 focus:outline-none"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(idx)}
                  onBlur={() => setActiveIndex(null)}
                />
              );
            })}
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span className="type-section-title tabular-nums text-ink">
            {activeSlice ? `${activeSlice.pct}%` : total}
          </span>
          <span className="type-caption truncate max-w-20 mt-0.5">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
        </div>
      </div>

      <ul className="flex-1 w-full space-y-1.5 min-w-0">
        {slices.map((slice, idx) => (
          <li key={`${slice.label}-${idx}`}>
            <button
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
              className={[
                'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-[background-color] duration-150 cursor-pointer',
                activeIndex === idx ? 'bg-sunken' : 'hover:bg-sunken/60',
              ].join(' ')}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="text-ink type-label truncate">
                  {slice.label}
                </span>
              </span>
              <span className="type-caption tabular-nums shrink-0">
                {slice.value} ({slice.pct}%)
              </span>
            </button>
          </li>
        ))}
      </ul>

      <figcaption className="sr-only">
        {title}:{' '}
        {slices.map((s) => `${s.label} ${s.value} (${s.pct}%)`).join(', ')}.
      </figcaption>
    </figure>
  );
}
