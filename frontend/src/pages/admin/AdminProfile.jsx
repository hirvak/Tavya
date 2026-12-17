import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../hooks/useTheme';

const THEME_OPTIONS = [
  {
    id: 'teal-light',
    palette: 'teal',
    dark: false,
    title: 'Deep Teal Light',
    subtitle: 'Dark teal frame · cool pale canvas',
    shellHex: '#0E4446',
    canvasHex: '#EEF3F4',
    accentHex: '#14706F',
    mintHex: '#3DDC97',
  },
  {
    id: 'teal-dark',
    palette: 'teal',
    dark: true,
    title: 'Deep Teal Dark',
    subtitle: 'Midnight teal surfaces · mint highlights',
    shellHex: '#071D20',
    canvasHex: '#0D191B',
    accentHex: '#2AB7A9',
    mintHex: '#3DDC97',
  },
  {
    id: 'paper-light',
    palette: 'paper',
    dark: false,
    title: 'Paper Light',
    subtitle: 'Warm espresso frame · ivory studio paper',
    shellHex: '#221E1A',
    canvasHex: '#FAF6EF',
    accentHex: '#C26D4A',
    mintHex: '#4A6957',
  },
  {
    id: 'paper-dark',
    palette: 'paper',
    dark: true,
    title: 'Paper Dark',
    subtitle: 'Warm charcoal dark surfaces · soft clay accents',
    shellHex: '#181512',
    canvasHex: '#181512',
    accentHex: '#D17D5A',
    mintHex: '#7FA58E',
  },
];

export default function AdminProfile() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { palette, setPalette, isDark, setTheme, toggleTheme } = useTheme();

  const handleSelectTheme = (option) => {
    setPalette(option.palette);
    setTheme(option.dark ? 'dark' : 'light');
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.name || user?.email || 'AD')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1.5 min-w-0">
          <p className="type-eyebrow text-ink-muted">
            System Administration
          </p>
          <h1 className="type-page-title text-ink">
            Admin Profile & Theme
          </h1>
          <p className="type-body-sm text-ink-secondary">
            View your administrator account details and customize your workspace
            palette and light/dark appearance.
          </p>
        </div>

        <Link to="/admin" className="shrink-0">
          <Button variant="secondary" size="md" leftIcon={ArrowLeft}>
            Back to Overview
          </Button>
        </Link>
      </header>

      {/* Account details (read-only from /auth/me) */}
      <Card as="section" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-accent-soft border border-accent/25 text-accent-hover type-section-title flex items-center justify-center shrink-0">
              {initials || 'AD'}
            </div>
            <div className="min-w-0">
              <h2 className="type-section-title text-ink truncate">
                Administrator Account
              </h2>
              <p className="type-caption text-ink-secondary">
                Account profile synced from the authentication service.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="ai">
              <ShieldCheck size={12} strokeWidth={2} aria-hidden="true" />
              <span>{user?.role || 'ADMIN'}</span>
            </Badge>
            <Badge variant={user?.is_active === false ? 'danger' : 'success'} dot>
              {user?.is_active === false ? 'Deactivated' : 'Active'}
            </Badge>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 type-body-sm">
          <div className="min-w-0">
            <dt className="type-eyebrow text-ink-muted">Name</dt>
            <dd className="type-label text-ink mt-1 break-words">
              {user?.name || 'Administrator'}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="type-eyebrow text-ink-muted">Email</dt>
            <dd className="type-label text-ink mt-1 break-all">
              {user?.email || '—'}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="type-eyebrow text-ink-muted">Role</dt>
            <dd className="type-label text-ink mt-1">
              {user?.role || 'ADMIN'}
            </dd>
          </div>

          {user?.created_at ? (
            <div className="min-w-0">
              <dt className="type-eyebrow text-ink-muted">Member since</dt>
              <dd className="type-label text-ink tabular-nums mt-1">
                {new Date(user.created_at).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </dd>
            </div>
          ) : null}
        </dl>
      </Card>

      {/* Theme & Palette */}
      <Card as="section" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h2 className="type-section-title text-ink">
              Appearance & Theme
            </h2>
            <p className="type-caption text-ink-secondary">
              Switch between Deep Teal and Paper palettes in light or dark mode.
              Preferences are saved automatically in this browser.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="accent" dot>
              {palette === 'teal' ? 'Deep Teal' : 'Paper'} ·{' '}
              {isDark ? 'Dark' : 'Light'}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={isDark ? Sun : Moon}
              onClick={toggleTheme}
            >
              {isDark ? 'Light mode' : 'Dark mode'}
            </Button>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Admin theme palette and brightness"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {THEME_OPTIONS.map((option) => {
            const selected =
              palette === option.palette && isDark === option.dark;

            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleSelectTheme(option)}
                className={[
                  'text-left rounded-2xl border p-3.5 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer flex items-start gap-3',
                  selected
                    ? 'border-accent bg-accent-soft/60 bg-[image:var(--gradient-selected)] shadow-xs'
                    : 'border-border bg-surface hover:bg-sunken/60 hover:border-border-strong',
                ].join(' ')}
              >
                <span
                  aria-hidden="true"
                  className="w-12 h-10 rounded-lg border border-border overflow-hidden flex shrink-0 shadow-xs"
                  style={{ backgroundColor: option.canvasHex }}
                >
                  <span
                    className="w-3.5 h-full shrink-0 flex flex-col justify-between p-1"
                    style={{ backgroundColor: option.shellHex }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: option.mintHex }}
                    />
                  </span>
                  <span className="flex-1 p-1.5 flex items-end justify-end">
                    <span
                      className="w-3 h-1.5 rounded-full"
                      style={{ backgroundColor: option.accentHex }}
                    />
                  </span>
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-card-title text-ink">
                      {option.title}
                    </span>
                    {selected ? (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-accent text-on-accent shrink-0">
                        <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    ) : option.dark ? (
                      <Moon
                        size={14}
                        strokeWidth={1.75}
                        className="text-ink-muted shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sun
                        size={14}
                        strokeWidth={1.75}
                        className="text-ink-muted shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="type-caption text-ink-secondary mt-0.5">
                    {option.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Session & Workspace Actions */}
      <Card as="section" className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="type-card-title text-ink">Session</h2>
          <p className="type-caption text-ink-secondary">
            Return to the Admin dashboard or sign out of your current session.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link to="/admin">
            <Button variant="secondary" size="md" leftIcon={ArrowLeft}>
              Admin Dashboard
            </Button>
          </Link>
          <Button
            variant="danger"
            size="md"
            leftIcon={LogOut}
            onClick={handleLogout}
          >
            Log out
          </Button>
        </div>
      </Card>
    </div>
  );
}
