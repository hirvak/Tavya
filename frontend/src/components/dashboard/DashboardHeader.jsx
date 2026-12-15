import { Mic, Plus } from 'lucide-react';
import { formatTodayDate } from '../../lib/formatDate';
import Button from '../ui/Button';

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardHeader({
  userName,
  onCreateNote,
  onRecordAudio,
}) {
  const displayName = userName?.trim() || 'there';

  return (
    <header className="relative overflow-hidden rounded-2xl bg-surface border border-border px-5 py-6 sm:px-7 sm:py-7 shadow-[var(--shadow-card)] flex flex-col md:flex-row md:items-end justify-between gap-5 animate-studio-fade">
      <div className="space-y-2 min-w-0">
        <div className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-sage"
          />
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
            {formatTodayDate()}
          </p>
        </div>

        <h1 className="font-serif text-[28px] sm:text-[34px] font-semibold text-ink tracking-tight leading-tight">
          {getTimeGreeting()}, {displayName}
        </h1>
        <p className="text-sm text-ink-secondary max-w-xl leading-relaxed">
          Your quiet desk for voice memos, transcripts, and structured notes.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {onRecordAudio ? (
          <Button
            variant="secondary"
            size="md"
            leftIcon={Mic}
            onClick={onRecordAudio}
          >
            Record Audio
          </Button>
        ) : null}
        <Button variant="primary" size="md" leftIcon={Plus} onClick={onCreateNote}>
          Create New Note
        </Button>
      </div>
    </header>
  );
}
