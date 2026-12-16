export default function EmptyState({
  icon: Icon = null,
  title,
  description,
  action = null,
  compact = false,
  className = '',
}) {
  return (
    <div
      className={[
        'bg-surface border border-border rounded-2xl text-center',
        compact ? 'px-5 py-8' : 'px-6 py-12',
        'shadow-[var(--shadow-card)] flex flex-col items-center justify-center animate-studio-fade',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {Icon ? (
        <div
          className={[
            'relative flex items-center justify-center',
            compact ? 'mb-3' : 'mb-4',
          ].join(' ')}
        >
          <div
            aria-hidden="true"
            className={[
              'rounded-2xl bg-sunken/80 border border-border flex items-center justify-center shadow-[var(--shadow-card)]',
              compact ? 'w-12 h-12' : 'w-14 h-14',
            ].join(' ')}
          >
            <div
              className={[
                'rounded-xl bg-surface border border-border/80 flex items-center justify-center text-accent',
                compact ? 'w-8 h-8' : 'w-10 h-10',
              ].join(' ')}
            >
              <Icon size={compact ? 16 : 18} strokeWidth={1.75} aria-hidden="true" />
            </div>
          </div>
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-sage-soft border border-sage-border"
          />
        </div>
      ) : null}
      {title ? (
        <h3 className="font-serif text-xl font-semibold text-ink">{title}</h3>
      ) : null}
      {description ? (
        <p className="text-sm text-ink-secondary max-w-md mt-1.5 leading-relaxed">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
