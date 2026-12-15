import { useEffect } from 'react';
import Sidebar from './Sidebar';

export default function MobileDrawer({ isOpen, onClose, user, onLogout }) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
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
      className="fixed inset-0 z-50 lg:hidden flex bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative h-full flex animate-studio-slide shadow-[var(--shadow-overlay)]">
        <Sidebar
          user={user}
          onNavigate={onClose}
          onLogout={onLogout}
          onCloseMobile={onClose}
        />
      </div>
    </div>
  );
}
