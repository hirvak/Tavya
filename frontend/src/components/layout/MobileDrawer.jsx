import { useEffect } from 'react';
import { X } from 'lucide-react';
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
      <div className="relative h-full flex animate-studio-fade">
        <Sidebar user={user} onNavigate={onClose} onLogout={onLogout} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="absolute top-3.5 -right-11 p-2 rounded-lg bg-surface border border-border text-ink-secondary hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
