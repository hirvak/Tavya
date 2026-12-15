const TONE_CLASSES = {
  neutral: 'bg-sunken border-border text-ink-secondary',
  accent: 'bg-accent-soft border-accent/25 text-accent',
  sage: 'bg-sage-soft border-sage-border text-sage',
  warning: 'bg-warning/15 border-warning/30 text-warning',
};

export default function StatsCard({
  label,
  value,
  icon: Icon = null,
  helper,
  tone = 'neutral',
}) {
  const iconToneClass = TONE_CLASSES[tone] || TONE_CLASSES.neutral;

  return (
    <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-shadow duration-150 ease-in-out flex items-start justify-between gap-3">
      <div className="space-y-1.5 min-w-0">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-ink-muted truncate">
          {label}
        </p>
        <p className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-none tabular-nums">
          {value}
        </p>
        {helper ? (
          <p className="text-xs text-ink-secondary pt-1 truncate">{helper}</p>
        ) : null}
      </div>

      {Icon ? (
        <div
          className={[
            'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
            iconToneClass,
          ].join(' ')}
        >
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
}
