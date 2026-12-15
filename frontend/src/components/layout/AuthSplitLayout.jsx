import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import BrandMark from './BrandMark';

/**
 * Editorial split-screen container shared by Login and Register pages.
 */
export default function AuthSplitLayout({ children }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex bg-paper text-ink relative">
      {/* Desktop theme toggle in top-right */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        className="hidden lg:inline-flex fixed top-5 right-5 z-20 p-2.5 rounded-xl bg-surface border border-border text-ink-secondary hover:text-ink hover:bg-sunken shadow-[var(--shadow-card)] transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
      >
        {isDark ? (
          <Sun size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Moon size={18} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      {/* Left editorial panel (hidden on mobile) */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 bg-paper border-r border-border">
        <BrandMark size="lg" />

        <div className="max-w-md space-y-8">
          {/* Editorial waveform illustration in primary clay accent & muted sage */}
          <svg
            viewBox="0 0 280 72"
            fill="none"
            className="w-64 h-16 text-accent"
            aria-hidden="true"
          >
            <line x1="12" y1="30" x2="12" y2="42" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="28" y1="22" x2="28" y2="50" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="44" y1="14" x2="44" y2="58" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="60" y1="26" x2="60" y2="46" stroke="var(--color-sage)" strokeWidth="3" strokeLinecap="round" />
            <line x1="76" y1="8" x2="76" y2="64" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="92" y1="18" x2="92" y2="54" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="108" y1="28" x2="108" y2="44" stroke="var(--color-sage)" strokeWidth="3" strokeLinecap="round" />
            <line x1="124" y1="12" x2="124" y2="60" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="140" y1="20" x2="140" y2="52" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="156" y1="30" x2="156" y2="42" stroke="var(--color-sage)" strokeWidth="3" strokeLinecap="round" />
            <line x1="172" y1="24" x2="172" y2="48" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="188" y1="16" x2="188" y2="56" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <line x1="204" y1="28" x2="204" y2="44" stroke="var(--color-sage)" strokeWidth="3" strokeLinecap="round" />
            <line x1="220" y1="32" x2="220" y2="40" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>

          <div className="space-y-3">
            <h1 className="font-serif text-[34px] font-semibold text-ink tracking-tight leading-tight">
              Quiet pages for spoken and written thought.
            </h1>
            <p className="text-base leading-[1.7] text-ink-secondary">
              Capture voice memos, create multilingual transcripts, and turn
              conversations into clear, structured notes on warm paper.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="px-3 py-1 rounded-full bg-sunken border border-border text-xs font-medium text-ink-secondary">
              Audio Studio
            </span>
            <span className="px-3 py-1 rounded-full bg-sage-soft border border-sage-border text-xs font-medium text-sage">
              Multilingual Transcripts
            </span>
            <span className="px-3 py-1 rounded-full bg-accent-soft border border-accent/25 text-xs font-medium text-accent-hover">
              AI Workspace
            </span>
          </div>
        </div>

        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
          VoiceNote · Studio Paper Workspace
        </p>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-10 bg-sunken/85 min-w-0">
        <div className="lg:hidden w-full max-w-[420px] flex items-center justify-between mb-6">
          <BrandMark size="md" />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-xl bg-surface border border-border text-ink-secondary hover:text-ink hover:bg-elevated shadow-[var(--shadow-card)] transition-[color,background-color] duration-150 ease-in-out cursor-pointer"
          >
            {isDark ? (
              <Sun size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="w-full max-w-[420px] bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-[var(--shadow-overlay)] animate-studio-fade">
          {children}
        </div>
      </div>
    </div>
  );
}
