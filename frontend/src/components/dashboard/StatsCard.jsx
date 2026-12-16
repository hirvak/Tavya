const TONE_CLASSES = {
  neutral: {
    topBorder: 'border-t-border',
    icon: 'text-ink-muted',
  },
  accent: {
    topBorder: 'border-t-accent',
    icon: 'text-accent',
  },
  sage: {
    topBorder: 'border-t-sage',
    icon: 'text-sage',
  },
  warning: {
    topBorder: 'border-t-highlighter',
    icon: 'text-ink-secondary',
  },
};

export default function StatsCard({
  label,
  value,
  icon: Icon = null,
  helper,
  tone = 'neutral',
}) {
  const toneMeta = TONE_CLASSES[tone] || TONE_CLASSES.neutral;

  return (
    <div
      className={[
        'bg-surface border border-border border-t-2 rounded-[16px] p-4 sm:p-5 shadow-[var(--shadow-card)] flex items-start justify-between gap-3',
        toneMeta.topBorder,
      ].join(' ')}
    >
      <div className="space-y-1.5 min-w-0">
        <p className="type-label text-ink-secondary truncate">
          {label}
        </p>
        <p className="type-stat text-ink">
          {value}
        </p>
        {helper ? (
          <p className="type-caption pt-0.5 truncate">{helper}</p>
        ) : null}
      </div>

      {Icon ? (
        <span className={`pt-0.5 shrink-0 ${toneMeta.icon}`}>
          <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
        </span>
      ) : null}
    </div>
  );
}
