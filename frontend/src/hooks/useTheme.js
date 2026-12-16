import { useCallback, useEffect, useState } from 'react';

export const THEME_STORAGE_KEY = 'voicenote_theme';
export const PALETTE_STORAGE_KEY = 'voicenote_palette';
export const DEFAULT_PALETTE = 'teal';

const THEME_CHANGE_EVENT = 'voicenote-theme-change';
const PALETTE_CHANGE_EVENT = 'voicenote-palette-change';

function normalizePalette(value) {
  return value === 'paper' ? 'paper' : 'teal';
}

function readIsDark() {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function readPalette() {
  if (typeof document === 'undefined') return DEFAULT_PALETTE;
  const attr = document.documentElement.getAttribute('data-palette');
  if (attr === 'teal' || attr === 'paper') return attr;
  try {
    return normalizePalette(localStorage.getItem(PALETTE_STORAGE_KEY));
  } catch {
    return DEFAULT_PALETTE;
  }
}

function writeThemeToDom(nextDark) {
  if (typeof document === 'undefined') return;
  if (nextDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

function writePaletteToDom(nextPalette) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-palette', normalizePalette(nextPalette));
}

function applyTheme(nextDark) {
  writeThemeToDom(nextDark);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
  window.dispatchEvent(
    new CustomEvent(THEME_CHANGE_EVENT, { detail: { isDark: nextDark } })
  );
}

function applyPalette(nextPalette) {
  const normalized = normalizePalette(nextPalette);
  writePaletteToDom(normalized);
  try {
    localStorage.setItem(PALETTE_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
  window.dispatchEvent(
    new CustomEvent(PALETTE_CHANGE_EVENT, { detail: { palette: normalized } })
  );
}

/**
 * Shared light/dark and palette (`paper` | `teal`) theme hook synced across all layout & settings controls.
 */
export function useTheme() {
  const [isDark, setIsDark] = useState(readIsDark);
  const [palette, setPaletteState] = useState(readPalette);

  useEffect(() => {
    // Ensure DOM always carries an explicit data-palette attribute once mounted.
    if (
      typeof document !== 'undefined' &&
      !document.documentElement.getAttribute('data-palette')
    ) {
      writePaletteToDom(palette);
    }

    const syncThemeFromDom = () => {
      setIsDark(readIsDark());
    };

    const syncPaletteFromDom = () => {
      setPaletteState(readPalette());
    };

    const handleStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY) {
        const nextDark = event.newValue === 'dark';
        writeThemeToDom(nextDark);
        setIsDark(nextDark);
      } else if (event.key === PALETTE_STORAGE_KEY) {
        const nextPalette = normalizePalette(event.newValue);
        writePaletteToDom(nextPalette);
        setPaletteState(nextPalette);
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, syncThemeFromDom);
    window.addEventListener(PALETTE_CHANGE_EVENT, syncPaletteFromDom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, syncThemeFromDom);
      window.removeEventListener(PALETTE_CHANGE_EVENT, syncPaletteFromDom);
      window.removeEventListener('storage', handleStorage);
    };
  }, [palette]);

  const setTheme = useCallback((mode) => {
    applyTheme(mode === 'dark');
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(!readIsDark());
  }, []);

  const setPalette = useCallback((nextPalette) => {
    applyPalette(nextPalette);
  }, []);

  const togglePalette = useCallback(() => {
    applyPalette(readPalette() === 'teal' ? 'paper' : 'teal');
  }, []);

  return {
    isDark,
    theme: isDark ? 'dark' : 'light',
    setTheme,
    toggleTheme,
    palette,
    isTealPalette: palette === 'teal',
    setPalette,
    togglePalette,
  };
}
