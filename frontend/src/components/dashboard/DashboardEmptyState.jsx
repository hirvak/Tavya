import { FileText, Plus } from 'lucide-react';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';

export default function DashboardEmptyState({ onCreateNote }) {
  return (
    <EmptyState
      icon={FileText}
      title="Nothing written yet"
      description="Nothing written yet. Start with a thought."
      action={
        <Button variant="primary" leftIcon={Plus} onClick={onCreateNote}>
          Create your first note
        </Button>
      }
    />
  );
}
