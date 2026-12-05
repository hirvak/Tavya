import { useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Mail,
  Moon,
  Plus,
  Search,
  Sparkles,
  Star,
  Sun,
  Trash2,
} from 'lucide-react';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import Input, { Textarea } from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Skeleton, { SkeletonCard } from '../components/ui/Skeleton';
import { ToastItem, useToast } from '../components/ui/Toast';

const PALETTE_TOKENS = [
  { name: 'Paper', token: '--color-paper', swatchClass: 'bg-paper', role: 'App background' },
  { name: 'Sunken', token: '--color-sunken', swatchClass: 'bg-sunken', role: 'Sidebar, input wells, hover' },
  { name: 'Surface', token: '--color-surface', swatchClass: 'bg-surface', role: 'Cards, modals, inputs' },
  { name: 'Elevated', token: '--color-elevated', swatchClass: 'bg-elevated', role: 'Menus, toasts, raised UI' },
  { name: 'Border', token: '--color-border', swatchClass: 'bg-border', role: '1px dividers & outlines' },
  { name: 'Ink', token: '--color-ink', swatchClass: 'bg-ink', role: 'Headings & note body' },
  { name: 'Ink secondary', token: '--color-ink-secondary', swatchClass: 'bg-ink-secondary', role: 'Secondary labels & copy' },
  { name: 'Ink muted', token: '--color-ink-muted', swatchClass: 'bg-ink-muted', role: 'Metadata & placeholders' },
  { name: 'Accent', token: '--color-accent', swatchClass: 'bg-accent', role: 'Primary buttons & focus ring' },
  { name: 'Accent hover', token: '--color-accent-hover', swatchClass: 'bg-accent-hover', role: 'Hover & accent-soft text' },
  { name: 'Accent soft', token: '--color-accent-soft', swatchClass: 'bg-accent-soft', role: 'Active nav & subtle badges' },
  { name: 'On accent', token: '--color-on-accent', swatchClass: 'bg-on-accent', role: 'Text on accent buttons' },
  { name: 'Success', token: '--color-success', swatchClass: 'bg-success', role: 'Saved state & confirmations' },
  { name: 'Warning', token: '--color-warning', swatchClass: 'bg-warning', role: 'Favourite star fill only' },
  { name: 'Danger', token: '--color-danger', swatchClass: 'bg-danger', role: 'Delete & inline errors' },
];

export default function DesignSystemPreview() {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [isDark, setIsDark] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark'
  );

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

  const triggerLoadingDemo = () => {
    setLoadingDemo(true);
    window.setTimeout(() => {
      setLoadingDemo(false);
      showToast({
        title: 'Saved just now',
        message: 'Simulated button loading state finished cleanly.',
        variant: 'success',
      });
    }, 900);
  };

  return (
    <div className="space-y-10">
      {/* Header */}
      <header className="space-y-4 border-b border-border pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">Dev Only · /dev/theme</Badge>
            <Badge variant="success">Studio Paper</Badge>
          </div>
          <Button
            variant="secondary"
            size="md"
            leftIcon={isDark ? Sun : Moon}
            onClick={toggleTheme}
          >
            {isDark ? 'Switch to light theme' : 'Preview dark theme'}
          </Button>
        </div>

        <h1 className="font-serif text-[30px] sm:text-[32px] font-semibold text-ink leading-tight">
          Studio Paper Design System
        </h1>
        <p className="text-sm sm:text-base text-ink-secondary max-w-2xl leading-relaxed">
          Warm off-white paper surfaces, subtle 1px borders, one accent colour
          used sparingly, and Fraunces + Inter editorial typography — with an
          optional dark theme stored in localStorage.
        </p>
      </header>

      {/* 1. Colour Palette */}
      <section aria-labelledby="palette-heading" className="space-y-4">
        <div>
          <h2
            id="palette-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Colour palette
          </h2>
          <p className="text-sm text-ink-secondary">
            Defined once as CSS variables on{' '}
            <code className="font-mono text-xs bg-sunken border border-border px-1.5 py-0.5 rounded text-ink">
              :root
            </code>{' '}
            and{' '}
            <code className="font-mono text-xs bg-sunken border border-border px-1.5 py-0.5 rounded text-ink">
              [data-theme=&quot;dark&quot;]
            </code>{' '}
            in{' '}
            <code className="font-mono text-xs bg-sunken border border-border px-1.5 py-0.5 rounded text-ink">
              src/styles/index.css
            </code>
            .
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {PALETTE_TOKENS.map((item) => (
            <div
              key={item.token}
              className="bg-surface border border-border rounded-xl p-3 space-y-2.5"
            >
              <div
                className={`h-12 w-full rounded-lg border border-border ${item.swatchClass}`}
              />
              <div>
                <p className="text-sm font-medium text-ink">{item.name}</p>
                <p className="font-mono text-[11px] text-ink-muted">
                  {item.token}
                </p>
                <p className="text-xs text-ink-secondary mt-0.5">{item.role}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Surface Depth Preview */}
      <section aria-labelledby="surfaces-heading" className="space-y-4">
        <div>
          <h2
            id="surfaces-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Surface hierarchy
          </h2>
          <p className="text-sm text-ink-secondary">
            Borders instead of shadows create clear separation across paper,
            sunken, surface, and elevated layers.
          </p>
        </div>

        <div className="bg-sunken border border-border rounded-xl p-5">
          <p className="text-xs font-mono text-ink-muted mb-3">
            Sunken layer (--color-sunken)
          </p>
          <div className="bg-surface border border-border rounded-xl p-5">
            <p className="text-xs font-mono text-ink-muted mb-3">
              Surface layer (--color-surface)
            </p>
            <div className="bg-elevated border border-border rounded-xl p-4">
              <p className="text-xs font-mono text-ink-secondary">
                Elevated layer (--color-elevated) — menus, toasts &amp; raised
                controls
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Typography */}
      <section aria-labelledby="typography-heading" className="space-y-4">
        <div>
          <h2
            id="typography-heading"
            className="font-serif text-xl font-semibold text-ink"
          >
            Typography
          </h2>
          <p className="text-sm text-ink-secondary">
            Fraunces (600) for headings and titles, Inter (400/500/600) for UI
            and body, JetBrains Mono for future timestamps.
          </p>
        </div>

        <div className="bg-surface border border-border rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <span className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              Note Title · Fraunces 600 · 36px
            </span>
            <p className="font-serif text-[36px] font-semibold text-ink leading-tight">
              Morning Field Notes on Quiet Software
            </p>
          </div>

          <div className="space-y-1 border-t border-border pt-5">
            <span className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              Page Title · Fraunces 600 · 28–32px
            </span>
            <p className="font-serif text-[30px] font-semibold text-ink leading-tight">
              My Notes
            </p>
          </div>

          <div className="space-y-1 border-t border-border pt-5">
            <span className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              Note Body · Inter 400 · 16px / 1.7 line-height
            </span>
            <p className="text-base leading-[1.7] text-ink max-w-2xl">
              VoiceNote is a writing-first workspace. Notes sit on warm paper
              with calm borders and generous line spacing so longer drafts feel
              effortless to read and revise.
            </p>
          </div>

          <div className="space-y-1 border-t border-border pt-5">
            <span className="font-mono text-[11px] text-ink-muted uppercase tracking-wider">
              UI &amp; Technical Timestamps · Inter 14px &amp; JetBrains Mono
            </span>
            <div className="flex flex-wrap items-center gap-4 text-sm text-ink-muted">
              <span>Last edited 4 minutes ago · 312 words</span>
              <span className="font-mono text-xs bg-sunken border border-border px-2 py-0.5 rounded-md text-success">
                00:02:18.450
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Buttons & Badges */}
      <section aria-labelledby="controls-heading" className="space-y-4">
        <h2
          id="controls-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Buttons &amp; badges
        </h2>

        <div className="bg-surface border border-border rounded-xl p-6 space-y-6">
          <div className="space-y-2.5">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Button variants
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                leftIcon={Plus}
                onClick={triggerLoadingDemo}
                loading={loadingDemo}
              >
                Primary action
              </Button>
              <Button variant="secondary" leftIcon={Search}>
                Secondary
              </Button>
              <Button variant="ghost" leftIcon={Star}>
                Ghost
              </Button>
              <Button
                variant="danger"
                leftIcon={Trash2}
                onClick={() => setModalOpen(true)}
              >
                Delete note
              </Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Button sizes
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="sm">
                Small
              </Button>
              <Button variant="secondary" size="md">
                Medium (40px)
              </Button>
              <Button variant="secondary" size="lg">
                Large
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Badges
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">Neutral</Badge>
              <Badge variant="soon">Soon</Badge>
              <Badge variant="accent">Active</Badge>
              <Badge variant="success">Synced</Badge>
              <Badge variant="warning">
                <Star
                  size={14}
                  strokeWidth={1.75}
                  className="fill-warning text-warning"
                  aria-hidden="true"
                />
                Favourite
              </Badge>
              <Badge variant="danger">Error</Badge>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Inputs */}
      <section aria-labelledby="inputs-heading" className="space-y-4">
        <h2
          id="inputs-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Inputs &amp; textarea
        </h2>

        <div className="bg-surface border border-border rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          <Input
            label="Email address"
            type="email"
            leftIcon={Mail}
            placeholder="you@example.com"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            hint="We will never share your email."
          />

          <Input
            label="Password"
            type={showPassword ? 'text' : 'password'}
            placeholder="At least 8 characters"
            hint="At least 8 characters"
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="p-1 rounded text-ink-muted hover:text-ink transition-[color] duration-150 ease-in-out cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            }
          />

          <Input
            label="Validation error example"
            type="email"
            defaultValue="hirva@example.com"
            error="This email is already registered"
          />

          <Input
            label="Disabled field"
            value="Read-only workspace field"
            disabled
            readOnly
          />

          <Textarea
            label="Quick note draft"
            placeholder="Write a plain-text thought..."
            className="md:col-span-2"
            rows={3}
          />
        </div>
      </section>

      {/* 6. Modal & Toasts */}
      <section aria-labelledby="feedback-heading" className="space-y-4">
        <h2
          id="feedback-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Modal &amp; toasts
        </h2>

        <div className="bg-surface border border-border rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open confirmation modal
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                showToast({
                  title: 'Note updated',
                  message: 'Your changes have been saved.',
                  variant: 'success',
                })
              }
            >
              Trigger success toast
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                showToast({
                  title: "Couldn't update favourite",
                  message: 'Restored previous state. Please try again.',
                  variant: 'error',
                })
              }
            >
              Trigger error toast
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
            <ToastItem
              variant="success"
              title="Saved just now"
              message="Icon and green indicator confirm saved changes."
            />
            <ToastItem
              variant="error"
              title="Can't reach the server"
              message="Icon and danger indicator signal failed requests."
            />
          </div>
        </div>
      </section>

      {/* 7. Skeleton & Empty State */}
      <section aria-labelledby="states-heading" className="space-y-4">
        <h2
          id="states-heading"
          className="font-serif text-xl font-semibold text-ink"
        >
          Loading skeletons &amp; empty state
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <div className="bg-surface border border-border rounded-xl p-5 space-y-3">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-10 w-28 mt-2" />
          </div>
        </div>

        <EmptyState
          icon={FileText}
          title="Nothing written yet"
          description="Nothing written yet. Start with a thought."
          action={
            <Button
              variant="primary"
              leftIcon={Sparkles}
              onClick={() =>
                showToast({
                  title: 'EmptyState action clicked',
                  message: 'In Stage 2 this creates your first note.',
                  variant: 'info',
                })
              }
            >
              New note
            </Button>
          }
        />
      </section>

      {/* Confirmation modal preview */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Delete 'Morning Field Notes'?"
        description="This can't be undone. Permanently removing a note clears it from your workspace."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setModalOpen(false);
                showToast({
                  title: 'Delete modal confirmed (preview)',
                  message: 'Actual note deletion will be wired in Stage 2.',
                  variant: 'info',
                });
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </div>
  );
}
