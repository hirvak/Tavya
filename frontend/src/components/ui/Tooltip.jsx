import { cloneElement, isValidElement, useEffect, useId, useRef, useState } from 'react';

/**
 * Accessible hover/focus tooltip with optional keyboard shortcut pill.
 * Supplements (never replaces) the child control's accessible name.
 */
export default function Tooltip({
  content,
  shortcut = '',
  side = 'top',
  align = 'center',
  delayMs = 180,
  disabled = false,
  className = '',
  children,
}) {
  const tooltipId = useId();
  const [visible, setVisible] = useState(false);
  const timerRef = useRef(null);

  const clearShowTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearShowTimer();
  }, []);

  useEffect(() => {
    if (!visible) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        clearShowTimer();
        setVisible(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible]);

  useEffect(() => {
    if (disabled || !content) {
      clearShowTimer();
      setVisible(false);
    }
  }, [disabled, content]);

  if (!content || disabled) {
    return children;
  }

  const scheduleShow = (immediate = false) => {
    clearShowTimer();
    if (immediate || delayMs <= 0) {
      setVisible(true);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setVisible(true);
    }, delayMs);
  };

  const hide = () => {
    clearShowTimer();
    setVisible(false);
  };

  const trigger = isValidElement(children)
    ? cloneElement(children, {
        'aria-describedby':
          [children.props?.['aria-describedby'], visible ? tooltipId : null]
            .filter(Boolean)
            .join(' ') || undefined,
      })
    : children;

  const verticalClass = side === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';
  const horizontalClass =
    align === 'end'
      ? 'right-0'
      : align === 'start'
      ? 'left-0'
      : 'left-1/2 -translate-x-1/2';
  const positionClass = `${verticalClass} ${horizontalClass}`;

  return (
    <span
      className={['relative inline-flex', className].filter(Boolean).join(' ')}
      onMouseEnter={() => scheduleShow(false)}
      onMouseLeave={hide}
      onFocus={() => scheduleShow(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          hide();
        }
      }}
      onPointerDown={hide}
    >
      {trigger}
      {visible ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={[
            'pointer-events-none absolute z-50 whitespace-nowrap',
            'inline-flex items-center gap-1.5 rounded-lg border border-border bg-elevated px-2.5 py-1',
            'text-[11px] font-medium text-ink shadow-[var(--shadow-overlay)] animate-studio-fade',
            positionClass,
          ].join(' ')}
        >
          <span>{content}</span>
          {shortcut ? (
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-surface border border-border text-ink-muted leading-none">
              {shortcut}
            </kbd>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
