import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidthClass = 'max-w-md',
}) {
  const titleId = useId();
  const dialogPanelRef = useRef(null);
  const previousFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      const panel = dialogPanelRef.current;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const focusables = Array.from(
          panel.querySelectorAll(FOCUSABLE_SELECTOR)
        ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          panel.focus();
        }
      }
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseRef.current?.();
        return;
      }

      if (event.key === 'Tab' && dialogPanelRef.current) {
        const panel = dialogPanelRef.current;
        const focusables = Array.from(
          panel.querySelectorAll(FOCUSABLE_SELECTOR)
        ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);

        if (focusables.length === 0) {
          event.preventDefault();
          panel.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            !panel.contains(document.activeElement)
          ) {
            event.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !panel.contains(document.activeElement)
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);

      if (
        previousFocusRef.current instanceof HTMLElement &&
        previousFocusRef.current.isConnected
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        ref={dialogPanelRef}
        tabIndex={-1}
        className={[
          'w-full max-h-[90vh] flex flex-col bg-surface border border-border rounded-2xl p-6 focus:outline-none',
          'shadow-[var(--shadow-overlay)] animate-studio-scale',
          maxWidthClass,
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            {title ? (
              <h2
                id={titleId}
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
