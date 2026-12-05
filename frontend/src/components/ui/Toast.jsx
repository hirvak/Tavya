import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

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
    iconClass: 'text-success',
  },
  error: {
    icon: AlertCircle,
    accentClass: 'text-ink border-l-danger',
    iconClass: 'text-danger',
  },
};

export function ToastItem({
  title,
  message,
  variant = 'info',
  onDismiss,
}) {
  const style = TOAST_STYLES[variant] || TOAST_STYLES.info;
  const Icon = style.icon;

  return (
    <div
      role="status"
      className={[
        'w-full max-w-sm bg-elevated border border-border border-l-4 rounded-xl px-4 py-3',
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
          <p className="text-sm font-medium text-ink">{title}</p>
        ) : null}
        {message ? (
          <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
            {message}
          </p>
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

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, message, variant = 'info', duration = 4000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, message, variant }]);

      if (duration > 0) {
        window.setTimeout(() => {
          dismissToast(id);
        }, duration);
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
