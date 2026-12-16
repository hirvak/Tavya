import { Loader2 } from 'lucide-react';

const VARIANT_CLASSES = {
  primary:
    'bg-accent text-on-accent border border-transparent hover:bg-accent-hover active:bg-accent-hover',
  secondary:
    'bg-surface text-ink border border-border hover:bg-sunken active:bg-sunken',
  ghost:
    'bg-transparent text-ink-secondary border border-transparent hover:bg-sunken hover:text-ink active:bg-sunken',
  danger:
    'bg-transparent text-danger border border-border hover:bg-danger/10 hover:border-danger/40 active:bg-danger/15',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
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
        'inline-flex items-center justify-center font-medium rounded-lg',
        'transition-[color,background-color,border-color,transform] duration-150 ease-in-out cursor-pointer select-none',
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
          size={18}
          strokeWidth={1.75}
          className="animate-spin shrink-0"
          aria-hidden="true"
        />
      ) : LeftIcon ? (
        <LeftIcon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      ) : null}
      {children ? <span>{children}</span> : null}
      {!loading && RightIcon ? (
        <RightIcon size={18} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      ) : null}
    </button>
  );
}
