import { forwardRef, useId } from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';

const Input = forwardRef(function Input(
  {
    label,
    id,
    error,
    hint,
    leftIcon: LeftIcon = null,
    rightElement = null,
    className = '',
    inputClassName = '',
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = error ? `${inputId}-error` : undefined;
  const hintId = hint && !error ? `${inputId}-hint` : undefined;

  return (
    <div className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      {label ? (
        <label
          htmlFor={inputId}
          className="type-label text-ink select-none"
        >
          {label}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {LeftIcon ? (
          <span className="absolute left-3.5 text-ink-muted pointer-events-none flex items-center">
            <LeftIcon size={18} strokeWidth={1.75} aria-hidden="true" />
          </span>
        ) : null}

        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId || hintId}
          className={[
            'w-full min-h-11 py-2 bg-surface text-ink type-input rounded-[12px] border',
            'placeholder:text-ink-muted transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out',
            'disabled:bg-sunken disabled:text-ink-muted disabled:cursor-not-allowed',
            LeftIcon ? 'pl-10' : 'pl-3.5',
            rightElement ? 'pr-10' : 'pr-3.5',
            error
              ? 'border-danger focus:border-danger'
              : 'border-border hover:border-border-strong focus:border-accent',
            inputClassName,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />

        {rightElement ? (
          <div className="absolute right-2.5 flex items-center">
            {rightElement}
          </div>
        ) : null}
      </div>

      {error ? (
        <p
          id={errorId}
          className="inline-flex items-center gap-1.5 type-caption text-danger-ink"
          role="alert"
        >
          <AlertCircle size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={hintId} className="type-caption">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  {
    label,
    id,
    error,
    hint,
    rows = 4,
    className = '',
    textareaClassName = '',
    ...props
  },
  ref
) {
  const generatedId = useId();
  const textareaId = id || generatedId;
  const errorId = error ? `${textareaId}-error` : undefined;
  const hintId = hint && !error ? `${textareaId}-hint` : undefined;

  return (
    <div className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      {label ? (
        <label
          htmlFor={textareaId}
          className="type-label text-ink select-none"
        >
          {label}
        </label>
      ) : null}

      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId || hintId}
        className={[
          'w-full bg-surface text-ink type-input rounded-[12px] border px-3.5 py-2.5',
          'placeholder:text-ink-muted transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out',
          'disabled:bg-sunken disabled:text-ink-muted disabled:cursor-not-allowed',
          error
            ? 'border-danger focus:border-danger'
            : 'border-border hover:border-border-strong focus:border-accent',
          textareaClassName,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />

      {error ? (
        <p
          id={errorId}
          className="inline-flex items-center gap-1.5 type-caption text-danger-ink"
          role="alert"
        >
          <AlertCircle size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={hintId} className="type-caption">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const Select = forwardRef(function Select(
  {
    label,
    id,
    error,
    hint,
    children,
    className = '',
    selectClassName = '',
    ...props
  },
  ref
) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = error ? `${selectId}-error` : undefined;
  const hintId = hint && !error ? `${selectId}-hint` : undefined;

  return (
    <div className={['flex flex-col gap-1.5', className].filter(Boolean).join(' ')}>
      {label ? (
        <label
          htmlFor={selectId}
          className="type-label text-ink select-none"
        >
          {label}
        </label>
      ) : null}

      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={Boolean(error)}
          aria-describedby={errorId || hintId}
          className={[
            'w-full min-h-11 py-2 [-webkit-appearance:none] appearance-none bg-surface text-ink type-input rounded-[12px] border pl-3.5 pr-9',
            'transition-[color,background-color,border-color,box-shadow] duration-150 ease-in-out cursor-pointer',
            'disabled:bg-sunken disabled:text-ink-muted disabled:cursor-not-allowed',
            error
              ? 'border-danger focus:border-danger'
              : 'border-border hover:border-border-strong focus:border-accent',
            selectClassName,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
        />
      </div>

      {error ? (
        <p
          id={errorId}
          className="inline-flex items-center gap-1.5 type-caption text-danger-ink"
          role="alert"
        >
          <AlertCircle size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={hintId} className="type-caption">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export default Input;
