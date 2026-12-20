import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  FileText,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  Palette,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Sun,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import AiCredentialsSection from '../components/settings/AiCredentialsSection';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../context/AuthContext';
import { useSoundFeedback } from '../hooks/useSoundFeedback';
import { useTheme } from '../hooks/useTheme';
import { TRANSCRIPTION_LANGUAGE_OPTIONS } from '../lib/audio';

export function DashboardPlaceholder() {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <header className="space-y-2 border-b border-border pb-5">
        <Badge variant="success">Stage 2 · Authenticated</Badge>
        <h1 className="type-page-title text-ink">
          Welcome, {user?.name || 'Writer'}
        </h1>
        <p className="type-body-sm text-ink-secondary">
          Signed in as <span className="type-label text-ink">{user?.email}</span>.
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
        <h1 className="type-page-title text-ink">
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

const REDUCED_MOTION_STORAGE_KEY = 'voicenote_reduced_motion';
const DEFAULT_LANGUAGE_STORAGE_KEY = 'voicenote_default_language';

const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Profile', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'language', label: 'Language', icon: Languages },
  { id: 'audio', label: 'Audio', icon: Volume2 },
  { id: 'ai', label: 'AI & API Key', icon: KeyRound },
  { id: 'privacy', label: 'Data & Privacy', icon: Shield },
];

const THEME_COMBINATIONS = [
  {
    id: 'teal-light',
    palette: 'teal',
    dark: false,
    title: 'Deep Teal Light',
    subtitle: 'Dark teal workspace frame · cool pale canvas',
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

function readReducedMotionPref() {
  try {
    return localStorage.getItem(REDUCED_MOTION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readDefaultLanguagePref() {
  try {
    return localStorage.getItem(DEFAULT_LANGUAGE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function SettingsPlaceholder() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { palette, setPalette, isDark, setTheme } = useTheme();
  const { soundEnabled, setSoundEnabled, toggleSound, playSound } =
    useSoundFeedback();

  const [activeSection, setActiveSection] = useState('profile');
  const [reducedMotion, setReducedMotion] = useState(readReducedMotionPref);
  const [defaultLanguage, setDefaultLanguage] = useState(readDefaultLanguagePref);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleSelectThemeCombo = (combo) => {
    setPalette(combo.palette);
    setTheme(combo.dark ? 'dark' : 'light');
  };

  const handleToggleReducedMotion = () => {
    const next = !reducedMotion;
    setReducedMotion(next);
    document.documentElement.dataset.reducedMotion = next ? 'true' : 'false';
    try {
      localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleDefaultLanguageChange = (event) => {
    const next = event.target.value;
    setDefaultLanguage(next);
    try {
      if (next) {
        localStorage.setItem(DEFAULT_LANGUAGE_STORAGE_KEY, next);
      } else {
        localStorage.removeItem(DEFAULT_LANGUAGE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleResetLocalPreferences = () => {
    try {
      localStorage.removeItem(REDUCED_MOTION_STORAGE_KEY);
      localStorage.removeItem(DEFAULT_LANGUAGE_STORAGE_KEY);
      localStorage.removeItem('voicenote_palette');
      localStorage.removeItem('voicenote_theme');
      localStorage.removeItem('voicenote_sound_feedback');
    } catch {
      // Ignore storage errors
    }

    setReducedMotion(false);
    document.documentElement.dataset.reducedMotion = 'false';
    setDefaultLanguage('');
    setSoundEnabled(false);
    setPalette('teal');
    setTheme('light');
    setResetConfirmOpen(false);

    showToast({
      title: 'Browser preferences reset',
      message: 'Restored Deep Teal Light theme and default browser settings.',
      variant: 'success',
    });
  };

  const userInitial = (user?.name || user?.email || 'U')
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="border-b border-border pb-5 space-y-1.5">
        <p className="type-eyebrow text-ink-muted">
          Workspace Preferences
        </p>
        <h1 className="type-page-title text-ink">
          Settings
        </h1>
        <p className="type-body-sm text-ink-secondary">
          Manage your profile from{' '}
          <span className="type-label text-ink">/auth/me</span>, theme palette,
          audio chimes, and browser-stored studio preferences.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Section Navigation */}
        <nav
          aria-label="Settings sections"
          className="lg:col-span-3 flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0 lg:sticky lg:top-24"
        >
          {SETTINGS_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                aria-current={active ? 'location' : undefined}
                onClick={() => {
                  setActiveSection(sec.id);
                  document
                    .getElementById(`settings-${sec.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className={[
                  'inline-flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color] duration-150 cursor-pointer border text-left',
                  active
                    ? 'bg-surface border-accent/40 text-accent-hover shadow-xs'
                    : 'bg-transparent border-transparent text-ink-secondary hover:text-ink hover:bg-surface/70',
                ].join(' ')}
              >
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Content Stack */}
        <div className="lg:col-span-9 space-y-5">
          {/* 1. Profile */}
          <Card
            as="section"
            id="settings-profile"
            padding="lg"
            className="scroll-mt-24 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-accent-soft border border-accent/25 text-accent-hover type-section-title flex items-center justify-center shrink-0">
                  {userInitial}
                </div>
                <div className="min-w-0">
                  <h2 className="type-section-title text-ink truncate">
                    Profile
                  </h2>
                  <p className="type-caption text-ink-secondary">
                    Authenticated account details synced from the server.
                  </p>
                </div>
              </div>
              <Badge variant="success" dot>
                Active Session
              </Badge>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 type-body-sm">
              <div className="min-w-0">
                <dt className="type-eyebrow text-ink-muted">
                  Name
                </dt>
                <dd className="type-label text-ink mt-1 break-words">
                  {user?.name || 'Member'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="type-eyebrow text-ink-muted">
                  Email
                </dt>
                <dd className="type-label text-ink mt-1 break-all">
                  {user?.email || '—'}
                </dd>
              </div>
              {user?.created_at ? (
                <div className="min-w-0">
                  <dt className="type-eyebrow text-ink-muted">
                    Member since
                  </dt>
                  <dd className="type-label text-ink tabular-nums mt-1">
                    {new Date(user.created_at).toLocaleDateString()}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {/* 2. Appearance */}
          <Card
            as="section"
            id="settings-appearance"
            padding="lg"
            className="scroll-mt-24 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div className="space-y-0.5">
                <h2 className="font-sans text-lg font-semibold text-ink">
                  Appearance
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary">
                  Choose a theme palette and brightness mode. Saved immediately
                  in this browser.
                </p>
              </div>
              <Badge variant="accent" dot>
                {palette === 'teal' ? 'Deep Teal' : 'Paper'} ·{' '}
                {isDark ? 'Dark' : 'Light'}
              </Badge>
            </div>

            <div
              role="radiogroup"
              aria-label="Theme palette and brightness"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              {THEME_COMBINATIONS.map((combo) => {
                const selected =
                  palette === combo.palette && isDark === combo.dark;
                return (
                  <button
                    key={combo.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => handleSelectThemeCombo(combo)}
                    className={[
                      'text-left rounded-2xl border p-3.5 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer flex items-start gap-3',
                      selected
                        ? 'border-accent bg-accent-soft/60 bg-[image:var(--gradient-selected)] shadow-xs'
                        : 'border-border bg-surface hover:bg-sunken/60 hover:border-border-strong',
                    ].join(' ')}
                  >
                    {/* Visual mini frame swatch */}
                    <span
                      aria-hidden="true"
                      className="w-12 h-10 rounded-lg border border-border overflow-hidden flex shrink-0 shadow-xs"
                      style={{ backgroundColor: combo.canvasHex }}
                    >
                      <span
                        className="w-3.5 h-full shrink-0 flex flex-col justify-between p-1"
                        style={{ backgroundColor: combo.shellHex }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: combo.mintHex }}
                        />
                      </span>
                      <span className="flex-1 p-1.5 flex items-end justify-end">
                        <span
                          className="w-3 h-1.5 rounded-full"
                          style={{ backgroundColor: combo.accentHex }}
                        />
                      </span>
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {combo.title}
                        </span>
                        {selected ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-accent text-on-accent shrink-0">
                            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                          </span>
                        ) : combo.dark ? (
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
                      <p className="text-xs text-ink-secondary mt-0.5 leading-snug">
                        {combo.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-border/75 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-ink">Reduce motion</h3>
                <p className="text-xs text-ink-secondary">
                  Minimize UI transitions and animated waveform flourishes on top
                  of your OS motion setting.
                </p>
              </div>
              <Button
                type="button"
                role="switch"
                aria-checked={reducedMotion}
                variant={reducedMotion ? 'primary' : 'secondary'}
                size="sm"
                onClick={handleToggleReducedMotion}
                className="self-start sm:self-auto shrink-0"
              >
                {reducedMotion ? 'Reduced' : 'Standard motion'}
              </Button>
            </div>
          </Card>

          {/* 3. Language Defaults */}
          <Card
            as="section"
            id="settings-language"
            padding="lg"
            className="scroll-mt-24 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div className="space-y-0.5">
                <h2 className="font-sans text-lg font-semibold text-ink">
                  Language Defaults
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary">
                  Pre-select your preferred spoken language when starting new
                  transcriptions.
                </p>
              </div>
              <Badge variant="neutral">Saved locally</Badge>
            </div>

            <div className="max-w-sm">
              <Select
                id="settings-default-language"
                label="Default transcription language"
                value={defaultLanguage}
                onChange={handleDefaultLanguageChange}
                hint="Stored in this browser for Recording Details. You can override per recording at any time."
              >
                {TRANSCRIPTION_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </Card>

          {/* 4. Audio */}
          <Card
            as="section"
            id="settings-audio"
            padding="lg"
            className="scroll-mt-24 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-sans text-lg font-semibold text-ink">
                  Audio &amp; Sound Feedback
                </h2>
                <Badge variant="neutral">Off by default</Badge>
              </div>
              <p className="text-xs sm:text-sm text-ink-secondary">
                Play subtle synthesized studio chimes on recording start/stop
                and save actions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {soundEnabled ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  leftIcon={Sparkles}
                  onClick={() => playSound('tap')}
                >
                  Test chime
                </Button>
              ) : null}
              <Button
                type="button"
                role="switch"
                aria-checked={soundEnabled}
                variant={soundEnabled ? 'primary' : 'secondary'}
                leftIcon={soundEnabled ? Volume2 : VolumeX}
                onClick={toggleSound}
              >
                {soundEnabled ? 'Sound on' : 'Sound off'}
              </Button>
            </div>
          </Card>

          {/* 5. AI & API Key (BYOK) */}
          <AiCredentialsSection />

          {/* 6. Data & Privacy / Session */}
          <Card
            as="section"
            id="settings-privacy"
            padding="lg"
            className="scroll-mt-24 space-y-5"
          >
            <div className="space-y-0.5 border-b border-border pb-4">
              <h2 className="font-sans text-lg font-semibold text-ink">
                Data, Browser Storage &amp; Session
              </h2>
              <p className="text-xs sm:text-sm text-ink-secondary">
                Your audio recordings, transcripts, and notes live on the
                Tavya server under your account. Only UI preferences
                (theme, palette, motion, sound, sidebar layout, language
                defaults) and your session token are stored locally.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-ink">
                  Reset browser preferences
                </h3>
                <p className="text-xs text-ink-secondary">
                  Restores default theme, clears sound/motion/language browser
                  preferences without touching recordings or notes.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={RotateCcw}
                onClick={() => setResetConfirmOpen(true)}
                className="self-start sm:self-auto shrink-0"
              >
                Reset preferences
              </Button>
            </div>

            <div className="pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0">
                <h3 className="text-sm font-semibold text-ink">Sign out</h3>
                <p className="text-xs text-ink-secondary">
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
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={handleResetLocalPreferences}
        title="Reset browser preferences?"
        description="Your recordings, notes, and transcripts remain untouched on the server. Theme, palette, reduced motion, sound chimes, and language defaults in this browser will reset."
        cancelLabel="Cancel"
        confirmLabel="Reset preferences"
      />
    </div>
  );
}
