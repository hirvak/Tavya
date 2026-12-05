import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, LogOut, Moon, Settings as SettingsIcon, Star, Sun } from 'lucide-react';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';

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
  const [isDark, setIsDark] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark'
  );

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('voicenote_theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
      localStorage.setItem('voicenote_theme', 'light');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <header className="space-y-2 border-b border-border pb-5">
        <h1 className="font-serif text-[30px] sm:text-[32px] font-semibold text-ink leading-tight">
          Settings
        </h1>
        <p className="text-sm text-ink-secondary">
          Your account details from <code className="font-mono text-xs">/auth/me</code> and workspace appearance.
        </p>
      </header>

      {/* Profile card */}
      <section className="bg-surface border border-border rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-ink">
          <SettingsIcon size={18} strokeWidth={1.75} aria-hidden="true" />
          <h2 className="font-serif text-lg font-semibold">Profile</h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-ink-muted text-xs uppercase tracking-wider">Name</dt>
            <dd className="text-ink font-medium mt-1">{user?.name}</dd>
          </div>
          <div>
            <dt className="text-ink-muted text-xs uppercase tracking-wider">Email</dt>
            <dd className="text-ink font-medium mt-1">{user?.email}</dd>
          </div>
          {user?.created_at ? (
            <div>
              <dt className="text-ink-muted text-xs uppercase tracking-wider">Member since</dt>
              <dd className="text-ink font-medium mt-1">
                {new Date(user.created_at).toLocaleDateString()}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {/* Appearance card */}
      <section className="bg-surface border border-border rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink">Appearance</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Switch between Studio Paper light and dark themes.
          </p>
        </div>
        <Button
          variant="secondary"
          leftIcon={isDark ? Sun : Moon}
          onClick={toggleTheme}
        >
          {isDark ? 'Light theme' : 'Dark theme'}
        </Button>
      </section>

      {/* Session card */}
      <section className="bg-surface border border-border rounded-xl p-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-lg font-semibold text-ink">Session</h2>
          <p className="text-sm text-ink-secondary mt-0.5">
            Sign out and clear your saved access token from this browser.
          </p>
        </div>
        <Button variant="danger" leftIcon={LogOut} onClick={handleLogout}>
          Log out
        </Button>
      </section>
    </div>
  );
}
