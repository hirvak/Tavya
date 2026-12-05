export default function EmptyState({
  icon: Icon = null,
  title,
  description,
  action = null,
  className = '',
}) {
  return (
    <div
      className={[
        'bg-surface border border-border rounded-xl px-6 py-12 text-center',
        'flex flex-col items-center justify-center',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {Icon ? (
        <div className="w-11 h-11 rounded-full bg-sunken border border-border flex items-center justify-center text-ink-secondary mb-4">
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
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
