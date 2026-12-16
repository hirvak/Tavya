const VARIANT_CLASSES = {
  neutral: 'bg-sunken text-ink-secondary border-border type-pill',
  soon: 'bg-sunken text-ink-secondary border-border type-eyebrow',
  accent: 'bg-accent-soft text-accent-hover border-accent/25 type-pill',
  sage: 'bg-sage-soft text-sage border-sage-border type-pill',
  ai: 'bg-ai-soft text-ai border-ai/30 type-pill',
  record: 'bg-record/12 text-record-ink border-record/35 type-pill',
  highlighter: 'bg-highlight-soft text-ink border-highlight type-pill',
  highlight: 'bg-highlight-soft text-ink border-highlight type-pill',
  success: 'bg-success-soft text-success-ink border-success/30 type-pill',
  warning: 'bg-warning-soft text-warning-ink border-warning/35 type-pill',
  danger: 'bg-danger/10 text-danger-ink border-danger/30 type-pill',
  teal: 'bg-accent-soft text-accent-hover border-accent/25 type-pill',
  amber: 'bg-warning-soft text-warning-ink border-warning/35 type-pill',
};

const DOT_CLASSES = {
  neutral: 'bg-ink-muted',
  accent: 'bg-accent',
  sage: 'bg-sage',
  ai: 'bg-ai',
  record: 'bg-record',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  teal: 'bg-accent',
  amber: 'bg-warning',
};

export default function Badge({
  children,
  variant = 'neutral',
  dot = false,
  className = '',
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 min-w-0 px-2.5 py-0.5 rounded-full border',
        'whitespace-nowrap',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={[
            'w-1.5 h-1.5 rounded-full shrink-0',
            DOT_CLASSES[variant] || DOT_CLASSES.neutral,
          ].join(' ')}
        />
      ) : null}
      {children}
    </span>
  );
}

export function CountBadge({ children, className = '' }) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 rounded-full border border-border bg-sunken text-ink-secondary type-count-badge whitespace-nowrap',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  );
}

export { Badge as Pill };
