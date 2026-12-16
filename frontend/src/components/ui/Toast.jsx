import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  info: {
    icon: Info,
    accentClass: 'text-ink border-l-ink-secondary',
    iconClass: 'text-ink-secondary',
  },
  success: {
    icon: CheckCircle2,
    accentClass: 'text-ink border-l-success',
    iconClass: 'text-success-ink',
  },
  warning: {
    icon: AlertTriangle,
    accentClass: 'text-ink border-l-warning',
    iconClass: 'text-warning-ink',
  },
  error: {
    icon: AlertCircle,
    accentClass: 'text-ink border-l-danger',
    iconClass: 'text-danger-ink',
  },
};

export function ToastItem({
  title,
  message,
  variant = 'info',
  action = null,
  onDismiss,
}) {
  const style = TOAST_STYLES[variant] || TOAST_STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role="status"
      className={[
        'w-full max-w-sm bg-elevated/95 backdrop-blur-sm border border-border border-l-4 rounded-xl px-4 py-3',
        'shadow-[var(--shadow-overlay)] flex items-start gap-3 animate-studio-fade',
        style.accentClass,
      ].join(' ')}
    >
      <Icon
        size={18}
        strokeWidth={1.75}
        className={`mt-0.5 shrink-0 ${style.iconClass}`}
        aria-hidden="true"
      />
      <div className="flex-1 min-w-0">
        {title ? (
          <p className="type-label text-ink">{title}</p>
        ) : null}
        {message ? (
          <p className="type-caption text-ink-secondary mt-0.5">
            {message}
          </p>
        ) : null}
        {action?.label ? (
          <button
            type="button"
            onClick={() => {
              action.onClick?.();
              onDismiss?.();
            }}
            className="mt-2 inline-flex items-center type-link text-accent hover:text-accent-hover underline underline-offset-2 cursor-pointer"
          >
            {action.label}
          </button>
        ) : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 rounded-lg text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer shrink-0"
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timerId = timersRef.current.get(id);
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach((timerId) => window.clearTimeout(timerId));
      activeTimers.clear();
    };
  }, []);

  const showToast = useCallback(
    ({ title, message, variant = 'info', duration = 4000, action = null }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, message, variant, action }]);

      if (duration > 0) {
        const timerId = window.setTimeout(() => {
          timersRef.current.delete(id);
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timerId);
      }

      return id;
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto">
            <ToastItem
              title={toast.title}
              message={toast.message}
              variant={toast.variant}
              action={toast.action}
              onDismiss={() => dismissToast(toast.id)}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

export default ToastItem;
