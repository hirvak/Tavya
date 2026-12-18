import { Mic, Plus, Upload } from 'lucide-react';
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
  onUploadAudio,
}) {
  const displayName = userName?.trim() || 'there';

  return (
    <header className="border-b border-border pb-5 flex flex-col md:flex-row md:items-end justify-between gap-4 animate-studio-fade">
      <div className="space-y-1.5 min-w-0">
        <div className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-accent"
          />
          <p className="type-eyebrow text-ink-muted">
            {formatTodayDate()}
          </p>
        </div>

        <h1 className="type-page-title text-ink">
          {getTimeGreeting()}, {displayName}
        </h1>
        <p className="type-body-sm text-ink-secondary max-w-xl">
          Overview of your Tavya workspace, completed transcripts, and open action items.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {onRecordAudio ? (
          <Button
            variant="record"
            size="md"
            leftIcon={Mic}
            onClick={onRecordAudio}
          >
            Record
          </Button>
        ) : null}
        {onUploadAudio ? (
          <Button
            variant="secondary"
            size="md"
            leftIcon={Upload}
            onClick={onUploadAudio}
          >
            Upload
          </Button>
        ) : null}
        {onCreateNote ? (
          <Button
            variant="primary"
            size="md"
            leftIcon={Plus}
            onClick={onCreateNote}
          >
            New note
          </Button>
        ) : null}
      </div>
    </header>
  );
}
