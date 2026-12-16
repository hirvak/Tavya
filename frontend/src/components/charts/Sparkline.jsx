import { useId } from 'react';

/**
 * Lightweight accessible SVG sparkline (`>= 2` data points required).
 */
export default function Sparkline({
  data = [],
  label = 'Activity trend',
  colorVar = 'var(--color-accent)',
  height = 36,
  className = '',
}) {
  const gradId = useId();
  const points = Array.isArray(data)
    ? data.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
    : [];

  if (points.length < 2) {
    return null;
  }

  const width = 140;
  const padX = 4;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const range = maxVal - minVal || 1;

  const coords = points.map((val, idx) => {
    const x = padX + (idx / (points.length - 1)) * innerW;
    const y = padY + innerH - ((val - minVal) / range) * innerH;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });

  const linePath = coords
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1][0]} ${
    height - padY
  } L ${coords[0][0]} ${height - padY} Z`;

  const last = coords[coords.length - 1];
  const latestVal = points[points.length - 1];
  const firstVal = points[0];

  return (
    <figure className={['m-0', className].filter(Boolean).join(' ')}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        role="img"
        aria-label={`${label}: starts at ${firstVal}, ends at ${latestVal}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colorVar} stopOpacity="0.22" />
            <stop offset="100%" stopColor={colorVar} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={colorVar}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={last[0]} cy={last[1]} r="2.75" fill={colorVar} />
      </svg>
      <figcaption className="sr-only">
        {label} across {points.length} intervals, from {firstVal} to {latestVal}.
      </figcaption>
    </figure>
  );
}
