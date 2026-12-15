import { FileText, Mic, Plus } from 'lucide-react';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';

export default function DashboardEmptyState({ onCreateNote, onRecordAudio }) {
  return (
    <EmptyState
      icon={FileText}
      title="Nothing written yet"
      description="Start with a quick draft or capture a voice memo in the studio."
      action={
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button variant="primary" leftIcon={Plus} onClick={onCreateNote}>
            Create your first note
          </Button>
          {onRecordAudio ? (
            <Button variant="secondary" leftIcon={Mic} onClick={onRecordAudio}>
              Record voice note
            </Button>
          ) : null}
        </div>
      }
    />
  );
}
