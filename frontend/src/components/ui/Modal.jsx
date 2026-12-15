import { useEffect } from 'react';
import { X } from 'lucide-react';

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClass = 'max-w-md',
}) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        className={[
          'w-full max-h-[90vh] flex flex-col bg-surface border border-border rounded-2xl p-6',
          'shadow-[var(--shadow-overlay)] animate-studio-fade',
          maxWidthClass,
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            {title ? (
              <h2
                id="modal-title"
                className="font-serif text-xl font-semibold text-ink"
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="text-sm text-ink-secondary">{description}</p>
            ) : null}
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
            >
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {children ? (
          <div className="mt-4 overflow-y-auto min-h-0 pr-0.5">{children}</div>
        ) : null}

        {footer ? (
          <div className="mt-6 flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
