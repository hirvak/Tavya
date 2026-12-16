import { useId, useState } from 'react';

/**
 * Lightweight accessible SVG line chart with hover + keyboard focus tooltips.
 * Expects `{ label, value, detail? }[]`.
 */
export default function LineChart({
  data = [],
  unit = '',
  title = 'Trend over time',
  height = 180,
  strokeColorVar = 'var(--color-accent)',
  emptyText = 'Not enough data points yet.',
  className = '',
}) {
  const gradId = useId();
  const [activeIndex, setActiveIndex] = useState(null);
  const items = Array.isArray(data) ? data : [];

  if (items.length < 2) {
    return (
      <p className="text-xs text-ink-muted py-6 text-center">{emptyText}</p>
    );
  }

  const maxVal = Math.max(
    1,
    ...items.map((item) =>
      typeof item?.value === 'number' && Number.isFinite(item.value)
        ? Math.max(0, item.value)
        : 0
    )
  );

  const width = 440;
  const padTop = 18;
  const padBottom = 28;
  const padX = 20;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const coords = items.map((item, idx) => {
    const val = Math.max(0, Number(item.value) || 0);
    const x = padX + (idx / (items.length - 1)) * plotW;
    const y = padTop + plotH - (val / maxVal) * plotH;
    return {
      ...item,
      val,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
    };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${
    padTop + plotH
  } L ${coords[0].x} ${padTop + plotH} Z`;

  const activePoint =
    activeIndex !== null && coords[activeIndex] ? coords[activeIndex] : null;

  return (
    <figure className={['m-0 space-y-2', className].filter(Boolean).join(' ')}>
      <div className="flex items-center justify-between gap-2 min-h-[20px]">
        <span className="type-label text-ink-secondary">{title}</span>
        {activePoint ? (
          <span
            role="status"
            className="type-caption tabular-nums px-2 py-0.5 rounded-md bg-sunken border border-border text-ink"
          >
            {activePoint.detail || activePoint.label}: {activePoint.val}
            {unit ? ` ${unit}` : ''}
          </span>
        ) : (
          <span className="type-caption">
            Hover or tab points for values
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColorVar} stopOpacity="0.2" />
            <stop offset="100%" stopColor={strokeColorVar} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75, 1].map((step) => {
          const y = padTop + plotH - plotH * step;
          return (
            <line
              key={step}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="var(--color-border)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColorVar}
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((pt, idx) => {
          const isFocused = activeIndex === idx;
          return (
            <g key={`${pt.label}-${idx}`}>
              {isFocused ? (
                <line
                  x1={pt.x}
                  x2={pt.x}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="var(--color-border-strong)"
                  strokeDasharray="2 2"
                  strokeWidth="1"
                />
              ) : null}
              <circle
                tabIndex={0}
                role="button"
                aria-label={`${pt.detail || pt.label}: ${pt.val}${
                  unit ? ` ${unit}` : ''
                }`}
                cx={pt.x}
                cy={pt.y}
                r={isFocused ? 5.5 : 4}
                fill={isFocused ? 'var(--color-surface)' : strokeColorVar}
                stroke={strokeColorVar}
                strokeWidth={isFocused ? 2.5 : 1.5}
                className="cursor-pointer focus:outline-none"
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
              />
              <text
                x={pt.x}
                y={height - 8}
                textAnchor="middle"
                fill="var(--color-ink-muted)"
                className="type-caption tabular-nums"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>

      <figcaption className="sr-only">
        {title}:{' '}
        {coords
          .map((p) => `${p.label} ${p.val}${unit ? ` ${unit}` : ''}`)
          .join(', ')}
        .
      </figcaption>
    </figure>
  );
}
