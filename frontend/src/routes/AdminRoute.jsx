import { Navigate, Outlet, useLocation } from 'react-router-dom';
import BrandMark from '../components/layout/BrandMark';
import Skeleton from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';

export default function AdminRoute() {
  const { isAuthenticated, isInitializing, isAdmin } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div
        className="min-h-screen bg-paper flex items-center justify-center p-6"
        aria-busy="true"
        aria-label="Checking administrator authorization"
      >
        <div className="w-full max-w-sm bg-surface border border-border rounded-[16px] p-6 shadow-[var(--shadow-card)] space-y-4">
          <BrandMark size="sm" tone="surface" />
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
