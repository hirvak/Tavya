import { Mic, Moon, Sparkles, Sun, Users } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import BrandMark from './BrandMark';

const HERO_WAVE_BARS = [
  { height: 12, delay: 0, accent: false },
  { height: 22, delay: 140, accent: true },
  { height: 30, delay: 280, accent: false },
  { height: 18, delay: 420, accent: true },
  { height: 34, delay: 560, accent: true },
  { height: 24, delay: 700, accent: false },
  { height: 38, delay: 840, accent: true },
  { height: 26, delay: 980, accent: false },
  { height: 18, delay: 1120, accent: true },
  { height: 32, delay: 1260, accent: false },
  { height: 20, delay: 1400, accent: true },
  { height: 28, delay: 1540, accent: false },
  { height: 14, delay: 1680, accent: true },
];

const HERO_HIGHLIGHTS = [
  {
    icon: Mic,
    title: 'Audio Studio',
    detail: 'Record or upload clear voice memos',
  },
  {
    icon: Users,
    title: 'Speaker Labels',
    detail: 'Structured multilingual transcripts',
  },
  {
    icon: Sparkles,
    title: 'Grounded AI',
    detail: 'Cited answers & notes from your audio',
  },
];

/**
 * Full-height deep gradient hero + floating form container for Login and Register.
 */
export default function AuthSplitLayout({ children, animateHero = true }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-stage bg-[image:var(--gradient-feature)] text-ink relative overflow-x-clip">
      {/* Left gradient hero showcase (desktop) */}
      <div className="hidden lg:flex lg:w-[52%] flex-col justify-between p-8 xl:p-14 text-stage-ink stage-surface relative overflow-hidden">
        {/* Restrained ambient glow behind hero showcase */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-mint/10 blur-3xl"
        />

        <div className="relative flex items-center justify-between gap-4">
          <BrandMark size="lg" tone="stage" showTagline />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-stage-active border border-stage-border type-pill text-mint">
            <span className="w-1.5 h-1.5 rounded-full bg-mint" aria-hidden="true" />
            English · Hindi · Gujarati
          </span>
        </div>

        <div className="relative max-w-xl space-y-6 my-auto py-8">
          {/* Minimal animated audio visualizer (no enclosing card or background) */}
          <div
            className={[
              'flex items-center gap-2 h-10',
              animateHero ? 'animate-hero-enter' : 'opacity-0',
            ].join(' ')}
            aria-hidden="true"
          >
            {HERO_WAVE_BARS.map((bar, idx) => (
              <span
                key={idx}
                className={[
                  'w-[3px] rounded-full animate-tavya-wave',
                  bar.accent ? 'bg-mint' : 'bg-stage-ink/70',
                ].join(' ')}
                style={{
                  height: `${bar.height}px`,
                  animationDelay: `${bar.delay}ms`,
                }}
              />
            ))}
          </div>

          <div
            className={[
              'space-y-3.5',
              animateHero ? 'animate-hero-enter' : 'opacity-0',
            ].join(' ')}
            style={animateHero ? { animationDelay: '70ms' } : undefined}
          >
            <h1 className="type-display text-stage-ink">
              Turn spoken ideas into{' '}
              <em className="italic text-mint">structured</em>{' '}
              clarity.
            </h1>
            <p className="type-body text-stage-muted max-w-md">
              Capture voice memos, transcribe code-mixed conversations with
              speaker labels, and organize grounded AI notes in one calm studio.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {HERO_HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className={[
                    'rounded-xl bg-stage-card/80 border border-stage-border p-3 space-y-1.5',
                    animateHero ? 'animate-hero-enter' : 'opacity-0',
                  ].join(' ')}
                  style={
                    animateHero
                      ? { animationDelay: `${140 + idx * 70}ms` }
                      : undefined
                  }
                >
                  <Icon
                    size={15}
                    strokeWidth={1.85}
                    className="text-mint"
                    aria-hidden="true"
                  />
                  <p className="type-label font-semibold text-stage-ink">
                    {item.title}
                  </p>
                  <p className="type-caption text-stage-muted">
                    {item.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative type-eyebrow text-stage-muted">
          Tavya · Knowledge Workspace
        </p>
      </div>

      {/* Right floating form panel */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-10 bg-paper bg-[image:var(--gradient-canvas)] lg:rounded-l-[28px] min-w-0 relative">
        {/* Desktop theme toggle in top-right */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="hidden lg:inline-flex fixed top-5 right-5 z-20 p-2.5 rounded-xl bg-surface border border-border text-ink-secondary hover:text-ink hover:border-border-strong shadow-[var(--shadow-card)] transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer"
        >
          {isDark ? (
            <Sun size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon size={18} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

        {/* Mobile dark gradient hero strip */}
        <div className="lg:hidden stage-surface w-full max-w-[440px] rounded-[20px] p-5 mb-5 bg-stage bg-[image:var(--gradient-feature)] border border-stage-border text-stage-ink shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <BrandMark size="md" tone="stage" showTagline />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-xl bg-stage-card border border-stage-border text-stage-muted hover:text-stage-ink hover:bg-stage-hover transition-[color,background-color] duration-150 cursor-pointer"
            >
              {isDark ? (
                <Sun size={17} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon size={17} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="type-empty-title text-stage-ink">
              Spoken ideas,{' '}
              <em className="italic text-mint">structured</em>.
            </p>
            <span className="type-eyebrow px-2.5 py-0.5 rounded-full bg-stage-active border border-stage-border text-mint">
              EN · HI · GU
            </span>
          </div>
        </div>

        {/* Floating white/surface auth form card */}
        <div className="w-full max-w-[440px] bg-surface border border-border rounded-[20px] p-6 sm:p-8 shadow-[var(--shadow-overlay)]">
          {children}
        </div>
      </div>
    </div>
  );
}
