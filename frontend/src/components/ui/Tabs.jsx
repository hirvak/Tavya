import { useRef } from 'react';

/**
 * Accessible horizontal tabs with roving arrow-key navigation.
 */
export default function Tabs({
  items = [],
  value,
  onChange,
  ariaLabel = 'Tabs',
  variant = 'pill',
  className = '',
}) {
  const tabRefs = useRef([]);

  const handleKeyDown = (event, index) => {
    if (items.length <= 1) return;

    let nextIndex = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % items.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const target = items[nextIndex];
      if (target) {
        onChange?.(target.value);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  const isUnderline = variant === 'underline';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={[
        isUnderline
          ? 'inline-flex items-center gap-1 border-b border-border max-w-full overflow-x-auto overflow-y-hidden'
          : 'inline-flex items-center gap-1 rounded-[12px] border border-border bg-sunken p-1 max-w-full overflow-x-auto overflow-y-hidden',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {items.map((item, idx) => {
        const Icon = item.icon || null;
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange?.(item.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={[
              'inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer select-none transition-[color,background-color,border-color,box-shadow] duration-150',
              isUnderline
                ? [
                    'px-3 py-2 type-nav-item border-b-2 rounded-t-lg',
                    active
                      ? 'border-accent text-ink'
                      : 'border-transparent text-ink-muted hover:text-ink',
                  ].join(' ')
                : [
                    'min-h-9 px-3 py-1.5 rounded-lg type-nav-item',
                    active
                      ? 'bg-surface text-ink shadow-xs border border-border/70'
                      : 'text-ink-secondary hover:text-ink border border-transparent',
                  ].join(' '),
            ].join(' ')}
          >
            {Icon ? <Icon size={14} strokeWidth={1.8} aria-hidden="true" /> : null}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null ? (
              <span className="type-count-badge px-1.5 py-0.5 rounded-full bg-sunken text-ink-muted">
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
