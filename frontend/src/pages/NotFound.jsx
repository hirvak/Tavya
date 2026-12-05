import { Link } from 'react-router-dom';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';

export default function NotFound() {
  return (
    <div className="py-12">
      <EmptyState
        icon={FileQuestion}
        title="Page not found"
        description="The page you're looking for doesn't exist yet or has moved."
        action={
          <Link to="/">
            <Button variant="primary" leftIcon={ArrowLeft}>
              Back to workspace
            </Button>
          </Link>
        }
      />
    </div>
  );
}
