import { Link } from 'react-router-dom';
import { ArrowLeft, FileQuestion } from 'lucide-react';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';

export default function NotFound() {
  const { isAdmin } = useAuth();

  return (
    <div className="py-12">
      <EmptyState
        icon={FileQuestion}
        title="Page not found"
        description="The page you're looking for doesn't exist yet or has moved."
        action={
          <Link to={isAdmin ? '/admin' : '/'}>
            <Button variant="primary" leftIcon={ArrowLeft}>
              {isAdmin ? 'Back to admin console' : 'Back to workspace'}
            </Button>
          </Link>
        }
      />
    </div>
  );
}
