import { Link } from 'react-router-dom';
import { ArrowRight, Lock, Settings, ShieldAlert } from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';

const DEFAULT_LOCK_MESSAGE =
  'AI Workspace is currently locked. Choose Tavya Default AI or save and verify your own Azure OpenAI key in Settings to unlock AI features.';

export default function AiLockedState({
  mode = 'unset',
  reason = '',
  compact = false,
  title = 'AI Workspace is locked',
}) {
  const effectiveReason = (reason || '').trim() || DEFAULT_LOCK_MESSAGE;

  const statusLabel =
    mode === 'custom'
      ? 'BYOK verification required'
      : mode === 'default'
        ? 'Default AI unavailable'
        : 'No AI provider selected';

  if (compact) {
    return (
      <div
        role="status"
        className="rounded-xl border border-warning/35 bg-warning-soft/55 p-3.5 space-y-2.5"
      >
        <div className="flex items-start gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-warning-soft border border-warning/35 text-warning-ink flex items-center justify-center shrink-0 mt-0.5">
            <Lock size={14} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="type-card-title text-ink">{title}</p>
            <p className="type-caption text-ink-secondary">{effectiveReason}</p>
          </div>
        </div>

        <Link
          to="/settings#settings-ai"
          className="inline-flex items-center gap-1.5 type-link text-accent hover:text-accent-hover transition-[color] duration-150"
        >
          <Settings size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Go to Settings → AI &amp; API Key</span>
          <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <Card
      as="section"
      variant="standard"
      padding="lg"
      role="status"
      aria-label={title}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-2xl bg-warning-soft border border-warning/35 text-warning-ink flex items-center justify-center shrink-0">
            <Lock size={20} strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="type-section-title text-ink">{title}</h2>
              <Badge variant="warning" dot>
                {statusLabel}
              </Badge>
            </div>
            <p className="type-body-sm text-ink-secondary max-w-2xl">
              {effectiveReason}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-sunken/55 px-4 py-3 flex items-start gap-2.5">
        <ShieldAlert
          size={16}
          strokeWidth={1.75}
          className="text-ink-secondary mt-0.5 shrink-0"
          aria-hidden="true"
        />
        <p className="type-caption text-ink-secondary">
          Select <strong>Use Tavya Default AI</strong> to unlock immediately (when
          configured), or save your own Azure OpenAI credentials and pass{' '}
          <strong>Test Connection</strong>. Your notes, recordings, audio playback,
          and non-AI features remain fully accessible.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Link to="/settings#settings-ai">
          <Button variant="primary" size="md" leftIcon={Settings} rightIcon={ArrowRight}>
            Configure AI Provider in Settings
          </Button>
        </Link>
        <Link to="/notes">
          <Button variant="secondary" size="md">
            Go to My Notes
          </Button>
        </Link>
        <Link to="/library">
          <Button variant="ghost" size="md">
            Go to Audio Library
          </Button>
        </Link>
      </div>
    </Card>
  );
}
