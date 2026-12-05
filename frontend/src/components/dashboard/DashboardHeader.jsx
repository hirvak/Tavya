import { Plus } from 'lucide-react';
import { formatTodayDate } from '../../lib/formatDate';
import Button from '../ui/Button';

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardHeader({ userName, onCreateNote }) {
  const displayName = userName?.trim() || 'there';

  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          {formatTodayDate()}
        </p>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink leading-tight">
          {getTimeGreeting()}, {displayName}
        </h1>
        <p className="text-sm text-ink-secondary">
          Here&apos;s what&apos;s happening with your notes.
        </p>
      </div>

      <div className="shrink-0">
        <Button variant="primary" size="md" leftIcon={Plus} onClick={onCreateNote}>
          Create New Note
        </Button>
      </div>
    </header>
  );
}
