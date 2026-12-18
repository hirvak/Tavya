import { useEffect, useRef, useState } from 'react';
import { BRAND_TAGLINE } from '../../lib/brand';
import BrandMark from './BrandMark';

export const SPLASH_SESSION_KEY = 'tavya_intro_seen';

const SPLASH_BARS = [
  { height: 10, delay: 260 },
  { height: 18, delay: 360 },
  { height: 26, delay: 460 },
  { height: 16, delay: 560 },
  { height: 28, delay: 660 },
  { height: 18, delay: 760 },
  { height: 10, delay: 860 },
];

export function isReducedMotionPreferred() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  if (document.documentElement.getAttribute('data-reduced-motion') === 'true') {
    return true;
  }
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export function shouldPlayIntroSplash() {
  if (isReducedMotionPreferred()) {
    return false;
  }
  try {
    return sessionStorage.getItem(SPLASH_SESSION_KEY) !== 'true';
  } catch {
    return false;
  }
}

/**
 * Full-screen Deep Teal opening splash shown once per browser session
 * before revealing the login page.
 */
export default function TavyaSplash({ onRevealHero }) {
  const [visible, setVisible] = useState(() => shouldPlayIntroSplash());
  const [isFading, setIsFading] = useState(false);
  const revealHeroRef = useRef(onRevealHero);
  revealHeroRef.current = onRevealHero;

  useEffect(() => {
    if (!visible) {
      revealHeroRef.current?.();
      return undefined;
    }

    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, 'true');
    } catch {
      // Ignore storage failures in restricted contexts.
    }

    const fadeTimer = window.setTimeout(() => {
      setIsFading(true);
      revealHeroRef.current?.();
    }, 1850);

    const hideTimer = window.setTimeout(() => {
      setVisible(false);
    }, 2250);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <div
      data-palette="teal"
      role="presentation"
      aria-hidden="true"
      className={[
        'fixed inset-0 z-50 flex flex-col items-center justify-center px-6 bg-[#0E4446] text-white transition-opacity duration-400 ease-out stage-surface',
        isFading ? 'opacity-0 pointer-events-none' : 'opacity-100',
      ].join(' ')}
    >
      <div className="flex flex-col items-center text-center">
        <div className="animate-splash-logo">
          <BrandMark size="lg" tone="stage" showLabel showTagline={false} />
        </div>

        <p className="type-body text-[#A6C8C8] mt-3.5 animate-splash-tagline">
          {BRAND_TAGLINE}
        </p>

        <div className="mt-6 flex items-center justify-center gap-1.5 h-8">
          {SPLASH_BARS.map((bar, idx) => (
            <span
              key={idx}
              className="w-[3px] rounded-full bg-[#3DDC97] animate-tavya-wave"
              style={{
                height: `${bar.height}px`,
                animationDelay: `${bar.delay}ms`,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
