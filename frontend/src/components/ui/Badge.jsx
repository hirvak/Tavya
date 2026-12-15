const VARIANT_CLASSES = {
  neutral: 'bg-sunken text-ink-secondary border-border',
  soon: 'bg-sunken text-ink-secondary border-border uppercase tracking-wider text-[10px]',
  accent: 'bg-accent-soft text-accent-hover border-accent/25',
  sage: 'bg-sage-soft text-sage border-sage-border',
  success: 'bg-success/15 text-success border-success/30',
  warning: 'bg-warning/15 text-ink border-warning/35',
  danger: 'bg-danger/10 text-danger border-danger/30',
  teal: 'bg-success/15 text-success border-success/30',
  amber: 'bg-warning/15 text-ink border-warning/35',
};

export default function Badge({
  children,
  variant = 'neutral',
  className = '',
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1 min-w-0 px-2 py-0.5 rounded-full border',
        'text-xs font-medium leading-tight whitespace-nowrap',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  );
}
