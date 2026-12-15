import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, LogOut, Moon, Settings as SettingsIcon, Star, Sun } from 'lucide-react';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../hooks/useTheme';

export function DashboardPlaceholder() {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <Badge variant="success">Stage 2 · Authenticated</Badge>
        <h1 className="font-serif text-[30px] sm:text-[32px] font-semibold text-ink leading-tight">
          Welcome, {user?.name || 'Writer'}
        </h1>
        <p className="text-sm text-ink-secondary">
          Signed in as <span className="font-medium text-ink">{user?.email}</span>.
        </p>
      </header>

      <EmptyState
        icon={FileText}
        title="Dashboard & notes come in Stage 3"
        description="Authentication, session validation via /auth/me, and protected routes are active. Notes CRUD and dashboard stats will be added in Stage 3."
      />
    </div>
  );
}

export function NotesPlaceholder() {
  const [searchParams] = useSearchParams();
  const isFavourites = searchParams.get('favourite') === 'true';

  return (
    <div className="space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <Badge variant="neutral">Stage 3 Pending</Badge>
        <h1 className="font-serif text-[30px] sm:text-[32px] font-semibold text-ink leading-tight">
          {isFavourites ? 'Favourites' : 'My Notes'}
        </h1>
      </header>

      <EmptyState
        icon={isFavourites ? Star : FileText}
        title={isFavourites ? 'Favourites view comes in Stage 3' : 'Notes list comes in Stage 3'}
        description="Protected route access is verified. Notes listing, search, and editing will be connected in Stage 3."
      />
    </div>
  );
}

export function SettingsPlaceholder() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <header className="rounded-2xl bg-surface border border-border px-5 py-5 sm:px-7 sm:py-6 shadow-[var(--shadow-card)] space-y-1.5">
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
          Account
        </p>
        <h1 className="font-serif text-[28px] sm:text-[32px] font-semibold text-ink tracking-tight leading-tight">
          Settings
        </h1>
        <p className="text-sm text-ink-secondary">
          Your account details from <code className="font-mono text-xs">/auth/me</code> and workspace appearance.
        </p>
      </header>

      {/* Profile card */}
      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex items-center gap-2.5 text-ink">
          <span className="w-8 h-8 rounded-xl bg-sage-soft border border-sage-border text-sage flex items-center justify-center shrink-0">
            <SettingsIcon size={16} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <h2 className="font-serif text-lg font-semibold">Profile</h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-1">
          <div className="min-w-0">
            <dt className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              Name
            </dt>
            <dd className="text-ink font-medium mt-1 break-words">{user?.name}</dd>
          </div>
          <div className="min-w-0">
            <dt className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              Email
            </dt>
            <dd className="text-ink font-medium mt-1 break-all">{user?.email}</dd>
          </div>
          {user?.created_at ? (
            <div className="min-w-0">
              <dt className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
                Member since
              </dt>
              <dd className="font-mono text-xs text-ink font-medium mt-1">
                {new Date(user.created_at).toLocaleDateString()}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {/* Appearance card */}
      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-ink">Appearance</h2>
          <p className="text-sm text-ink-secondary">
            Switch between Studio Paper light and dark themes.
          </p>
        </div>
        <Button
          variant="secondary"
          leftIcon={isDark ? Sun : Moon}
          onClick={toggleTheme}
          className="self-start sm:self-auto shrink-0"
        >
          {isDark ? 'Light theme' : 'Dark theme'}
        </Button>
      </section>

      {/* Session card */}
      <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5 min-w-0">
          <h2 className="font-serif text-lg font-semibold text-ink">Session</h2>
          <p className="text-sm text-ink-secondary">
            Sign out and clear your saved access token from this browser.
          </p>
        </div>
        <Button
          variant="danger"
          leftIcon={LogOut}
          onClick={handleLogout}
          className="self-start sm:self-auto shrink-0"
        >
          Log out
        </Button>
      </section>
    </div>
  );
}
