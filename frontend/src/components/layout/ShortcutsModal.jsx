import Modal from '../ui/Modal';

function getModifierLabel() {
  if (
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')
  ) {
    return '⌘';
  }
  return 'Ctrl';
}

export default function ShortcutsModal({ isOpen, onClose }) {
  const mod = getModifierLabel();

  const sections = [
    {
      title: 'Global',
      items: [
        { keys: `${mod} + K`, description: 'Open or close Command Palette' },
        { keys: '?', description: 'Show keyboard shortcuts (outside text fields)' },
      ],
    },
    {
      title: 'Command Palette',
      items: [
        { keys: '↑ / ↓', description: 'Move between commands' },
        { keys: 'Home / End', description: 'Jump to first or last command' },
        { keys: 'Enter', description: 'Run selected command' },
        { keys: 'Esc', description: 'Close Command Palette' },
      ],
    },
    {
      title: 'Recording Player (/recordings/:id)',
      items: [
        { keys: 'Space', description: 'Play or pause audio' },
        { keys: 'J', description: 'Rewind 5 seconds' },
        { keys: 'K', description: 'Forward 5 seconds' },
      ],
    },
    {
      title: 'Audio Recorder (/record)',
      items: [
        { keys: 'Space', description: 'Start, pause/resume capture, or play preview' },
        { keys: 'S', description: 'Stop active recording' },
        { keys: 'Esc', description: 'Cancel active recording' },
      ],
    },
    {
      title: 'Ask My Recordings',
      items: [
        { keys: `${mod} + Enter`, description: 'Submit question' },
      ],
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Keyboard Shortcuts"
      description="Quick keys for navigating VoiceNote and controlling audio playback."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        {sections.map((section) => (
          <section key={section.title} className="space-y-2">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              {section.title}
            </h3>
            <ul className="divide-y divide-border rounded-xl border border-border bg-paper/60 overflow-hidden">
              {section.items.map((item) => (
                <li
                  key={`${section.title}-${item.keys}`}
                  className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm"
                >
                  <span className="text-ink-secondary">{item.description}</span>
                  <kbd className="shrink-0 rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                    {item.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
