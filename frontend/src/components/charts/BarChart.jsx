import { useState } from 'react';

/**
 * Lightweight accessible SVG bar chart with hover + keyboard focus tooltips.
 * Expects `{ label, value, detail? }[]`. Never invents missing items.
 */
export default function BarChart({
  data = [],
  unit = '',
  title = 'Bar chart',
  height = 180,
  barColorVar = 'var(--color-accent)',
  emptyText = 'No chart data available yet.',
  className = '',
}) {
  const [activeIndex, setActiveIndex] = useState(null);
  const items = Array.isArray(data) ? data : [];

  if (items.length === 0) {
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
  const padX = 16;
  const plotH = height - padTop - padBottom;
  const slotW = (width - padX * 2) / items.length;
  const barW = Math.min(34, Math.max(12, slotW * 0.56));
  const activeItem =
    activeIndex !== null && items[activeIndex] ? items[activeIndex] : null;

  return (
    <figure className={['m-0 space-y-2', className].filter(Boolean).join(' ')}>
      <div className="flex items-center justify-between gap-2 min-h-[20px]">
        <span className="type-label text-ink-secondary">{title}</span>
        {activeItem ? (
          <span
            role="status"
            className="type-caption tabular-nums px-2 py-0.5 rounded-md bg-sunken border border-border text-ink"
          >
            {activeItem.detail || activeItem.label}: {activeItem.value}
            {unit ? ` ${unit}` : ''}
          </span>
        ) : (
          <span className="type-caption">
            Hover or tab bars for values
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title}
      >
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

        {items.map((item, idx) => {
          const val = Math.max(0, Number(item.value) || 0);
          const ratio = val / maxVal;
          const barH = Math.max(val > 0 ? 4 : 1, ratio * plotH);
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + plotH - barH;
          const isFocused = activeIndex === idx;

          return (
            <g key={`${item.label}-${idx}`}>
              <rect
                tabIndex={0}
                role="button"
                aria-label={`${item.detail || item.label}: ${val}${
                  unit ? ` ${unit}` : ''
                }`}
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={6}
                fill={barColorVar}
                fillOpacity={isFocused || activeIndex === null ? 0.95 : 0.45}
                className="cursor-pointer transition-[fill-opacity] duration-150 focus:outline-none"
                stroke={isFocused ? 'var(--color-ink)' : 'none'}
                strokeWidth={isFocused ? 1.5 : 0}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
              />
              <text
                x={x + barW / 2}
                y={height - 8}
                textAnchor="middle"
                fill="var(--color-ink-muted)"
                className="type-caption tabular-nums"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>

      <figcaption className="sr-only">
        {title}:{' '}
        {items
          .map((item) => `${item.label} ${item.value}${unit ? ` ${unit}` : ''}`)
          .join(', ')}
        .
      </figcaption>
    </figure>
  );
}
