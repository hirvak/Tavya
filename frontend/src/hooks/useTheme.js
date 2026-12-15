import { useCallback, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'voicenote_theme';
const THEME_CHANGE_EVENT = 'voicenote-theme-change';

function readIsDark() {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function applyTheme(nextDark) {
  if (typeof document === 'undefined') return;
  if (nextDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
  window.dispatchEvent(
    new CustomEvent(THEME_CHANGE_EVENT, { detail: { isDark: nextDark } })
  );
}

/**
 * Shared light/dark theme hook synced across all layout & settings controls.
 */
export function useTheme() {
  const [isDark, setIsDark] = useState(readIsDark);

  useEffect(() => {
    const syncFromDom = () => {
      setIsDark(readIsDark());
    };

    const handleStorage = (event) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const nextDark = event.newValue === 'dark';
      if (nextDark) {
        document.documentElement.setAttribute('data-theme', 'dark');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
      setIsDark(nextDark);
    };

    window.addEventListener(THEME_CHANGE_EVENT, syncFromDom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncFromDom);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setTheme = useCallback((mode) => {
    applyTheme(mode === 'dark');
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(!readIsDark());
  }, []);

  return {
    isDark,
    theme: isDark ? 'dark' : 'light',
    setTheme,
    toggleTheme,
  };
}
