import { useEffect, useRef } from 'react';
import Sidebar from './Sidebar';

export default function MobileDrawer({ isOpen, onClose, user, onLogout }) {
  const previousFocusRef = useRef(null);
  const drawerPanelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.requestAnimationFrame(() => {
      const firstFocusable = drawerPanelRef.current?.querySelector('button, a');
      firstFocusable?.focus?.();
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key === 'Tab' && drawerPanelRef.current) {
        const focusable = Array.from(
          drawerPanelRef.current.querySelectorAll(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el instanceof HTMLElement && el.offsetParent !== null);
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      id="mobile-nav-drawer"
      className="fixed inset-0 z-50 lg:hidden flex bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="More navigation and workspace options"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerPanelRef}
        className="relative h-full flex animate-studio-slide shadow-[var(--shadow-overlay)]"
      >
        <Sidebar
          user={user}
          collapsed={false}
          onNavigate={onClose}
          onLogout={onLogout}
          onCloseMobile={onClose}
        />
      </div>
    </div>
  );
}
