/**
 * Deep Teal Studio reusable Card variants:
 * `standard` | `stat` | `feature` | `ai` | `list`
 */
const CARD_VARIANTS = {
  standard:
    'bg-surface border border-border rounded-[16px] p-5 sm:p-6 shadow-[var(--shadow-card)] text-ink',
  stat:
    'bg-surface border border-border rounded-[16px] p-5 shadow-[var(--shadow-card)] text-ink',
  feature:
    'studio-surface rounded-[20px] p-5 sm:p-6 border border-studio-border text-studio-ink shadow-[var(--shadow-card)] bg-studio bg-[image:var(--gradient-studio)]',
  ai:
    'relative overflow-hidden bg-surface bg-[image:var(--gradient-ai)] border border-border rounded-[16px] p-5 sm:p-6 shadow-[var(--shadow-card)] text-ink',
  list:
    'bg-surface border border-border rounded-[16px] px-4 py-3.5 shadow-[var(--shadow-card)] text-ink',
};

export default function Card({
  as: Component = 'div',
  variant = 'standard',
  interactive = false,
  className = '',
  children,
  ...props
}) {
  const isAi = variant === 'ai';
  const baseClass = CARD_VARIANTS[variant] || CARD_VARIANTS.standard;

  return (
    <Component
      className={[
        baseClass,
        interactive
          ? 'transition-[border-color,box-shadow,transform] duration-150 ease-out hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]'
          : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {isAi ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,var(--color-accent)_0%,var(--color-mint)_60%,transparent_100%)]"
        />
      ) : null}
      {children}
    </Component>
  );
}

export function StatCard({
  label,
  value,
  helper = '',
  icon: Icon = null,
  sparkline = null,
  accentTone = 'accent',
  className = '',
}) {
  const iconToneMap = {
    accent: 'bg-accent-soft text-accent-hover border-accent/20',
    record: 'bg-record/12 text-record-ink border-record/25',
    ai: 'bg-ai-soft text-ai border-ai/25',
    success: 'bg-success-soft text-success-ink border-success/25',
    neutral: 'bg-sunken text-ink-secondary border-border',
  };

  return (
    <Card variant="stat" className={['flex flex-col justify-between gap-3', className].filter(Boolean).join(' ')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="type-label text-ink-secondary truncate">{label}</p>
          <p className="type-stat text-ink">
            {value}
          </p>
        </div>

        {Icon ? (
          <span
            className={[
              'w-9 h-9 rounded-xl border flex items-center justify-center shrink-0',
              iconToneMap[accentTone] || iconToneMap.accent,
            ].join(' ')}
            aria-hidden="true"
          >
            <Icon size={17} strokeWidth={1.85} />
          </span>
        ) : null}
      </div>

      {sparkline ? <div className="pt-0.5">{sparkline}</div> : null}

      {helper ? (
        <p className="type-caption truncate">{helper}</p>
      ) : null}
    </Card>
  );
}
