import { Loader2 } from 'lucide-react';

const VARIANT_CLASSES = {
  primary:
    'bg-accent text-on-accent border border-transparent shadow-xs hover:bg-accent-hover active:bg-accent-hover',
  record:
    'bg-record text-on-record border border-transparent shadow-xs hover:bg-record-hover active:bg-record-hover',
  ai:
    'bg-ai text-on-ai border border-transparent shadow-xs hover:bg-ai-hover active:bg-ai-hover',
  secondary:
    'bg-surface text-ink border border-border hover:bg-sunken hover:border-border-strong active:bg-sunken',
  ghost:
    'bg-transparent text-ink-secondary border border-transparent hover:bg-sunken hover:text-ink active:bg-sunken',
  danger:
    'bg-transparent text-danger-ink border border-border hover:bg-danger/10 hover:border-danger/45 active:bg-danger/15',
};

const SIZE_CLASSES = {
  sm: 'min-h-8 py-1.5 px-3 type-button-sm gap-1.5',
  md: 'min-h-10 py-2 px-4 type-button gap-2',
  lg: 'min-h-12 py-2.5 px-5 type-button-lg gap-2',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  fullWidth = false,
  leftIcon: LeftIcon = null,
  rightIcon: RightIcon = null,
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center rounded-[12px]',
        'transition-[color,background-color,border-color,opacity,transform] duration-150 ease-in-out cursor-pointer select-none',
        'active:scale-[0.98] disabled:active:scale-100 disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {loading ? (
        <Loader2
          size={size === 'sm' ? 15 : 18}
          strokeWidth={1.75}
          className="animate-spin shrink-0"
          aria-hidden="true"
        />
      ) : LeftIcon ? (
        <LeftIcon
          size={size === 'sm' ? 15 : 18}
          strokeWidth={1.75}
          className="shrink-0"
          aria-hidden="true"
        />
      ) : null}
      {children ? <span>{children}</span> : null}
      {!loading && RightIcon ? (
        <RightIcon
          size={size === 'sm' ? 15 : 18}
          strokeWidth={1.75}
          className="shrink-0"
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
}
