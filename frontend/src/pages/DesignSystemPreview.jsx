import { useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Info,
  Mail,
  Mic,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  BarChart,
  DonutChart,
  LineChart,
  Sparkline,
} from '../components/charts';
import { Pill } from '../components/ui/Badge';
import Button from '../components/ui/Button';
import Card, { StatCard } from '../components/ui/Card';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import Input, { Select, Textarea } from '../components/ui/Input';
import Modal from '../components/ui/Modal';
import Skeleton, { SkeletonCard, SkeletonRow } from '../components/ui/Skeleton';
import Tabs from '../components/ui/Tabs';
import { ToastItem, useToast } from '../components/ui/Toast';
import Tooltip from '../components/ui/Tooltip';
import { useTheme } from '../hooks/useTheme';

const PALETTE_TOKENS = [
  { name: 'Paper', token: '--color-paper', swatchClass: 'bg-paper', role: 'Content background' },
  { name: 'Surface', token: '--color-surface', swatchClass: 'bg-surface', role: 'Cards, inputs, modals' },
  { name: 'Sunken', token: '--color-sunken', swatchClass: 'bg-sunken', role: 'Wells & hover rows' },
  { name: 'Border', token: '--color-border', swatchClass: 'bg-border', role: 'Hairline dividers' },
  { name: 'Ink', token: '--color-ink', swatchClass: 'bg-ink', role: 'Primary typography' },
  { name: 'Ink muted', token: '--color-ink-muted', swatchClass: 'bg-ink-muted', role: 'Metadata & labels' },
  { name: 'Accent', token: '--color-accent', swatchClass: 'bg-accent', role: 'Primary actions' },
  { name: 'Accent soft', token: '--color-accent-soft', swatchClass: 'bg-accent-soft', role: 'Active tints' },
  { name: 'Shell', token: '--color-shell', swatchClass: 'bg-shell', role: 'Outer frame & sidebar' },
  { name: 'Shell deep', token: '--color-shell-deep', swatchClass: 'bg-shell-deep', role: 'Feature gradient end' },
  { name: 'Mint', token: '--color-mint', swatchClass: 'bg-mint', role: 'Live & dark accents' },
  { name: 'Record', token: '--color-record', swatchClass: 'bg-record', role: 'Recording actions only' },
  { name: 'AI', token: '--color-ai', swatchClass: 'bg-ai', role: 'AI actions & labels' },
  { name: 'AI soft', token: '--color-ai-soft', swatchClass: 'bg-ai-soft', role: 'AI pill/strip background' },
  { name: 'Highlight', token: '--color-highlight', swatchClass: 'bg-highlight', role: 'Active playback segment' },
  { name: 'Success', token: '--color-success', swatchClass: 'bg-success', role: 'Ready & completed' },
  { name: 'Warning', token: '--color-warning', swatchClass: 'bg-warning', role: 'Pending & cautions' },
  { name: 'Danger', token: '--color-danger', swatchClass: 'bg-danger', role: 'Errors & delete' },
];

const SAMPLE_SPARKLINE = [8, 12, 10, 18, 16, 24, 29];

const SAMPLE_BAR_DATA = [
  { label: 'Mon', value: 14, detail: 'Monday' },
  { label: 'Tue', value: 28, detail: 'Tuesday' },
  { label: 'Wed', value: 19, detail: 'Wednesday' },
  { label: 'Thu', value: 42, detail: 'Thursday' },
  { label: 'Fri', value: 31, detail: 'Friday' },
  { label: 'Sat', value: 11, detail: 'Saturday' },
  { label: 'Sun', value: 23, detail: 'Sunday' },
];

const SAMPLE_DONUT_DATA = [
  { label: 'English', value: 18, colorVar: 'var(--color-accent)' },
  { label: 'Hindi-English', value: 7, colorVar: 'var(--color-ai)' },
  { label: 'Gujarati', value: 4, colorVar: 'var(--color-record)' },
];

const SAMPLE_LINE_DATA = [
  { label: 'W1', value: 34, detail: 'Week 1' },
  { label: 'W2', value: 48, detail: 'Week 2' },
  { label: 'W3', value: 41, detail: 'Week 3' },
  { label: 'W4', value: 65, detail: 'Week 4' },
];

export default function DesignSystemPreview() {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [selectedLang, setSelectedLang] = useState('en-IN');
  const [activeTab, setActiveTab] = useState('overview');
  const [activeUnderlineTab, setActiveUnderlineTab] = useState('notes');
  const [loadingDemo, setLoadingDemo] = useState(false);
  const { isDark, toggleTheme, isTealPalette, togglePalette } = useTheme();

  const triggerLoadingDemo = () => {
    setLoadingDemo(true);
    window.setTimeout(() => {
      setLoadingDemo(false);
      showToast({
        title: 'Saved just now',
        message: 'Simulated primary action completed cleanly.',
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
            <Pill variant="accent">Dev Only · /dev/theme</Pill>
            <Pill variant={isTealPalette ? 'success' : 'neutral'} dot>
              {isTealPalette ? 'Deep Teal Studio' : 'Paper (Inkwell)'}
            </Pill>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="md" onClick={togglePalette}>
              {isTealPalette ? 'Preview Paper palette' : 'Preview Deep Teal'}
            </Button>
            <Button
              variant="secondary"
              size="md"
              leftIcon={isDark ? Sun : Moon}
              onClick={toggleTheme}
            >
              {isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            </Button>
          </div>
        </div>

        <h1 className="type-page-title text-ink">
          Core Components &amp; Design System
        </h1>
        <p className="type-body-sm text-ink-secondary max-w-2xl">
          Shared cards, semantic buttons, pills, 44px controls, modals, toasts,
          and accessible SVG charts verified across all four theme combinations
          (<span className="type-label text-ink">Paper</span> /{' '}
          <span className="type-label text-ink">Deep Teal</span> in Light &amp;
          Dark).
        </p>
      </header>

      {/* 1. Colour Palette */}
      <section aria-labelledby="palette-heading" className="space-y-4">
        <div>
          <h2
            id="palette-heading"
            className="type-section-title text-ink"
          >
            Colour tokens
          </h2>
          <p className="type-body-sm text-ink-secondary">
            Semantic CSS variables resolved per{' '}
            <span className="type-label bg-sunken border border-border px-1.5 py-0.5 rounded text-ink">
              [data-palette]
            </span>{' '}
            and{' '}
            <span className="type-label bg-sunken border border-border px-1.5 py-0.5 rounded text-ink">
              [data-theme]
            </span>
            .
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {PALETTE_TOKENS.map((item) => (
            <div
              key={item.token}
              className="bg-surface border border-border rounded-2xl p-3 space-y-2 shadow-[var(--shadow-card)]"
            >
              <div
                className={`h-10 w-full rounded-xl border border-border ${item.swatchClass}`}
              />
              <div className="min-w-0">
                <p className="type-label text-ink truncate">
                  {item.name}
                </p>
                <p className="type-mono text-ink-muted truncate">
                  {item.token}
                </p>
                <p className="type-caption text-ink-secondary mt-0.5">
                  {item.role}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Typography */}
      <section aria-labelledby="typography-heading" className="space-y-4">
        <div>
          <h2
            id="typography-heading"
            className="type-section-title text-ink"
          >
            Typography &amp; multilingual script rules
          </h2>
          <p className="type-body-sm text-ink-secondary">
            Inter 600 for application headings, Inter 400/500 for UI and body,
            Fraunces strictly for selected brand moments, and JetBrains Mono for
            timestamps.
          </p>
        </div>

        <Card variant="standard" className="space-y-5">
          <div className="space-y-1">
            <span className="type-eyebrow text-ink-muted">
              Brand Moment Only · Fraunces 600 + Italic
            </span>
            <p className="type-display text-ink">
              Speak naturally, capture <em className="italic text-accent">every</em> word.
            </p>
          </div>

          <div className="space-y-1 border-t border-border pt-4">
            <span className="type-eyebrow text-ink-muted">
              Page Heading · Inter 600
            </span>
            <p className="type-page-title text-ink">
              Audio Studio &amp; Transcripts
            </p>
          </div>

          <div className="space-y-1.5 border-t border-border pt-4">
            <span className="type-eyebrow text-ink-muted">
              Transcript Reading Scale · Inter 17px / 28px + Multilingual
            </span>
            <p className="type-transcript text-ink max-w-3xl">
              Good morning everyone — today&apos;s design review covers Q3 mobile
              latency improvements. આજની મીટિંગમાં આપણે નવા ફીચર્સ વિશે વાત કરીશું,
              और अगली रिलीज़ की समयसीमा तय करेंगे।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <span className="type-mono bg-highlight text-on-highlight px-2.5 py-1 rounded-lg">
              00:14:28
            </span>
            <span className="type-caption tabular-nums bg-sunken border border-border px-2.5 py-1 rounded-lg text-ink-secondary">
              44.1 kHz · PCM
            </span>
          </div>
        </Card>
      </section>

      {/* 3. Cards & Visual Hierarchy */}
      <section aria-labelledby="cards-heading" className="space-y-4">
        <div>
          <h2
            id="cards-heading"
            className="type-section-title text-ink"
          >
            Card hierarchy (5 distinct variants)
          </h2>
          <p className="text-sm text-ink-secondary">
            Distinct surfaces prevent repetitive identical boxes: standard,
            stat with sparkline, dark feature gradient, periwinkle-accented AI
            card, and compact list row.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Recordings"
            value="42"
            helper="14.6 hrs captured"
            icon={AudioLines}
            accentTone="accent"
            sparkline={<Sparkline data={SAMPLE_SPARKLINE} label="Recordings sparkline" />}
          />

          <StatCard
            label="AI Notes Generated"
            value="19"
            helper="Structured outputs"
            icon={Sparkles}
            accentTone="ai"
            sparkline={
              <Sparkline
                data={[4, 7, 6, 11, 13, 15, 19]}
                label="AI notes sparkline"
                colorVar="var(--color-ai)"
              />
            }
          />

          <Card variant="feature" className="sm:col-span-2 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-studio-pill border border-studio-pill-border type-eyebrow text-studio-pill-ink">
                  <span className="w-1.5 h-1.5 rounded-full bg-mint" aria-hidden="true" />
                  Feature Card (20px radius)
                </span>
                <h3 className="type-section-title text-studio-ink">
                  Weekly Product Sync — Bilingual Review
                </h3>
              </div>
              <span className="type-mono text-studio-muted">
                18:42
              </span>
            </div>
            <p className="type-body-sm text-studio-muted line-clamp-2">
              Subtle light teal studio gradient in Light mode and matching dark teal gradient in Dark mode.
            </p>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card variant="standard" interactive className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-card-title text-ink">
                Standard Interactive Card
              </h3>
              <Pill variant="success" dot>
                Ready
              </Pill>
            </div>
            <p className="type-body-sm text-ink-secondary">
              Crisp <span className="type-label bg-sunken px-1 py-0.5 rounded">--color-surface</span> card with 16px corners, subtle border,
              and two-layer shadow elevation on hover.
            </p>
          </Card>

          <Card variant="ai" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <Sparkles size={16} strokeWidth={1.85} className="text-ai" aria-hidden="true" />
                <h3 className="type-card-title text-ink">
                  AI Generated Output Card
                </h3>
              </div>
              <Pill variant="ai">AI Summary</Pill>
            </div>
            <p className="type-body-sm text-ink-secondary">
              Includes the thin top teal-to-mint accent strip (<span className="type-label bg-sunken px-1 py-0.5 rounded">--color-accent</span>)
              identifying AI-synthesized workspace content.
            </p>
          </Card>
        </div>

        <Card variant="list" interactive className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sunken border border-border flex items-center justify-center text-accent shrink-0">
              <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="type-card-title text-ink truncate">
                Compact List Row Card
              </p>
              <p className="type-caption truncate">
                <span className="type-mono">04:12</span> · Hindi-English · Edited 2m ago
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm">
            Open
          </Button>
        </Card>
      </section>

      {/* 4. Semantic Buttons & Pills */}
      <section aria-labelledby="controls-heading" className="space-y-4">
        <h2
          id="controls-heading"
          className="type-section-title text-ink"
        >
          Semantic buttons &amp; reusable pills
        </h2>

        <Card variant="standard" className="space-y-6">
          <div className="space-y-2.5">
            <p className="type-eyebrow text-ink-muted">
              Semantic button variants
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                leftIcon={Plus}
                onClick={triggerLoadingDemo}
                loading={loadingDemo}
              >
                Primary (Teal)
              </Button>
              <Button variant="record" leftIcon={Mic}>
                Record (Coral)
              </Button>
              <Button variant="ai" leftIcon={Sparkles}>
                Generate AI (Periwinkle)
              </Button>
              <Button variant="secondary" leftIcon={Search}>
                Secondary
              </Button>
              <Button variant="ghost">Ghost</Button>
              <Button
                variant="danger"
                leftIcon={Trash2}
                onClick={() => setConfirmOpen(true)}
              >
                Delete
              </Button>
              <Button variant="primary" disabled>
                Disabled
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <p className="type-eyebrow text-ink-muted">
              Button heights (32px · 40px · 48px)
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" size="sm">
                Small (32px)
              </Button>
              <Button variant="secondary" size="md">
                Medium (40px)
              </Button>
              <Button variant="secondary" size="lg">
                Large (48px)
              </Button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-border pt-5">
            <p className="type-eyebrow text-ink-muted">
              Pills (status · language · priority · source · AI)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Pill variant="success" dot>
                Ready
              </Pill>
              <Pill variant="warning" dot>
                Pending
              </Pill>
              <Pill variant="record" dot>
                Recording
              </Pill>
              <Pill variant="danger" dot>
                High Priority
              </Pill>
              <Pill variant="accent">hi-en · Code-mixed</Pill>
              <Pill variant="neutral">Recorded Source</Pill>
              <Pill variant="ai">
                <Sparkles size={12} strokeWidth={1.8} aria-hidden="true" />
                AI Summary
              </Pill>
              <Pill variant="highlight">02:18 Active Segment</Pill>
            </div>
          </div>
        </Card>
      </section>

      {/* 5. 44px Inputs, Select, Tabs & Tooltip */}
      <section aria-labelledby="inputs-heading" className="space-y-4">
        <h2
          id="inputs-heading"
          className="type-section-title text-ink"
        >
          Inputs, dropdowns, tabs &amp; floating controls
        </h2>

        <Card variant="standard" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Input
              label="Email address (44px height)"
              type="email"
              leftIcon={Mail}
              placeholder="you@example.com"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              hint="Uses border-border-strong hover & teal focus outline."
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="At least 8 characters"
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink transition-[color] duration-150 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff size={17} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye size={17} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              }
            />

            <Select
              label="Transcription language (44px select)"
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
            >
              <option value="en-IN">English (India)</option>
              <option value="hi-en">Hindi-English (Code-mixed)</option>
              <option value="gu-en">Gujarati-English (Code-mixed)</option>
            </Select>

            <Input
              label="Validation error example"
              type="email"
              defaultValue="invalid@"
              error="Enter a valid email address"
            />

            <Textarea
              label="Notes textarea"
              placeholder="Start capturing structured thoughts..."
              className="md:col-span-2"
              rows={2}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
            <Tabs
              ariaLabel="Preview pill tabs"
              value={activeTab}
              onChange={setActiveTab}
              items={[
                { value: 'overview', label: 'Overview', icon: Info },
                { value: 'transcript', label: 'Transcript', badge: 12 },
                { value: 'audio', label: 'Audio', icon: Volume2 },
              ]}
            />

            <Tabs
              ariaLabel="Preview underline tabs"
              variant="underline"
              value={activeUnderlineTab}
              onChange={setActiveUnderlineTab}
              items={[
                { value: 'notes', label: 'Notes' },
                { value: 'ai', label: 'AI Studio' },
                { value: 'export', label: 'Export' },
              ]}
            />

            <Tooltip content="Accessible floating tooltip" shortcut="Ctrl+K">
              <Button variant="secondary" size="sm">
                Hover or focus me
              </Button>
            </Tooltip>
          </div>
        </Card>
      </section>

      {/* 6. SVG Chart Primitives */}
      <section aria-labelledby="charts-heading" className="space-y-4">
        <div>
          <h2
            id="charts-heading"
            className="type-section-title text-ink"
          >
            Accessible SVG chart primitives
          </h2>
          <p className="text-sm text-ink-secondary">
            Zero external charting libraries. All values shown below are demo
            fixtures for component inspection; Dashboard widgets will bind strictly
            to real user data.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card variant="standard">
            <BarChart
              data={SAMPLE_BAR_DATA}
              unit="min"
              title="Minutes recorded (Sample)"
            />
          </Card>

          <Card variant="standard">
            <LineChart
              data={SAMPLE_LINE_DATA}
              unit="notes"
              title="Weekly notes trend (Sample)"
              strokeColorVar="var(--color-ai)"
            />
          </Card>

          <Card variant="standard" className="flex flex-col justify-center">
            <DonutChart
              data={SAMPLE_DONUT_DATA}
              centerLabel="Recordings"
              title="Language distribution (Sample)"
            />
          </Card>
        </div>
      </section>

      {/* 7. Modal, ConfirmDialog, Toasts, Skeleton & EmptyState */}
      <section aria-labelledby="feedback-heading" className="space-y-4">
        <h2
          id="feedback-heading"
          className="type-section-title text-ink"
        >
          Feedback, dialogs, skeletons &amp; empty states
        </h2>

        <Card variant="standard" className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open modal
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Open confirm dialog
            </Button>
            <Button
              variant="secondary"
              leftIcon={CheckCircle2}
              onClick={() =>
                showToast({
                  title: 'Transcript exported',
                  message: 'Saved SRT cues with timestamps.',
                  variant: 'success',
                })
              }
            >
              Trigger toast
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <ToastItem
              variant="success"
              title="Saved just now"
              message="Subtle glass overlay with solid theme contrast."
            />
            <ToastItem
              variant="warning"
              title="Transcription queued"
              message="Worker heartbeat active; status updates automatically."
            />
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <div className="bg-surface border border-border rounded-2xl divide-y divide-border shadow-[var(--shadow-card)]">
            <SkeletonRow />
            <div className="p-5 space-y-2.5">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          </div>
        </div>

        <EmptyState
          icon={FileText}
          title="Nothing written yet"
          description="Selected empty states preserve Fraunces display typography for calm contrast."
          action={
            <Button variant="primary" leftIcon={Plus}>
              Create note
            </Button>
          }
        />
      </section>

      {/* Modal preview */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Modal heading in Inter"
        description="Accessible focus trap, Escape dismissal, and focus restoration preserved."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                showToast({
                  title: 'Confirmed',
                  message: 'Modal action completed.',
                  variant: 'success',
                });
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          Modal content inherits semantic surface, border, and overlay shadow
          tokens across all four theme combinations.
        </p>
      </Modal>

      {/* ConfirmDialog preview */}
      <ConfirmDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Delete preview item?"
        description="Destructive actions use readable danger text contrast and lock closing while confirming."
        confirmLabel="Delete item"
        onConfirm={() => {
          setConfirmOpen(false);
          showToast({
            title: 'Preview confirmed',
            message: 'Nothing was deleted in this dev showcase.',
            variant: 'info',
          });
        }}
      />
    </div>
  );
}
