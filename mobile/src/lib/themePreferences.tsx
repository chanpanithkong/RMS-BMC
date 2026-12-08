'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

export type ThemeColorId = 'emerald' | 'ocean' | 'amber' | 'rose' | 'indigo';
export type FontScaleId = 'sm' | 'md' | 'lg' | 'xl';

export interface ThemePreset {
  id: ThemeColorId;
  label: string;
  swatch: string;
  bgPreview: string;
}

export interface FontScaleOption {
  id: FontScaleId;
  label: string;
  shortLabel: string;
  percent: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'emerald', label: 'Emerald', swatch: '#004e3b', bgPreview: '#f4f4f2' },
  { id: 'ocean', label: 'Ocean', swatch: '#1e40af', bgPreview: '#f1f5f9' },
  { id: 'amber', label: 'Amber', swatch: '#9a3412', bgPreview: '#faf7f2' },
  { id: 'rose', label: 'Rose', swatch: '#9f1239', bgPreview: '#faf5f6' },
  { id: 'indigo', label: 'Indigo', swatch: '#3730a3', bgPreview: '#f3f4fa' },
];

export const FONT_SCALES: FontScaleOption[] = [
  { id: 'sm', label: 'Small', shortLabel: 'S', percent: '88%' },
  { id: 'md', label: 'Normal', shortLabel: 'M', percent: '100%' },
  { id: 'lg', label: 'Large', shortLabel: 'L', percent: '112%' },
  { id: 'xl', label: 'Extra Large', shortLabel: 'XL', percent: '125%' },
];

const THEME_STORAGE_KEY = 'rms.themeColor';
const FONT_STORAGE_KEY = 'rms.fontScale';

function isThemeColorId(v: string | null): v is ThemeColorId {
  return (
    v === 'emerald' ||
    v === 'ocean' ||
    v === 'amber' ||
    v === 'rose' ||
    v === 'indigo'
  );
}

function isFontScaleId(v: string | null): v is FontScaleId {
  return v === 'sm' || v === 'md' || v === 'lg' || v === 'xl';
}

function applyRootAttributes(theme: ThemeColorId, fontScale: FontScaleId) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.posTheme = theme;
  document.documentElement.dataset.fontScale = fontScale;
}

interface ThemePreferencesContextValue {
  themeColor: ThemeColorId;
  fontScale: FontScaleId;
  setThemeColor: (next: ThemeColorId) => void;
  setFontScale: (next: FontScaleId) => void;
  stepFontScale: (delta: -1 | 1) => void;
}

const ThemePreferencesContext = createContext<ThemePreferencesContextValue>({
  themeColor: 'emerald',
  fontScale: 'md',
  setThemeColor: () => {},
  setFontScale: () => {},
  stepFontScale: () => {},
});

export function ThemePreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [themeColor, setThemeColorState] = useState<ThemeColorId>('emerald');
  const [fontScale, setFontScaleState] = useState<FontScaleId>('md');

  useEffect(() => {
    let nextTheme: ThemeColorId = 'emerald';
    let nextFont: FontScaleId = 'md';
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemeColorId(savedTheme)) {
        nextTheme = savedTheme;
      }
      const savedFont = window.localStorage.getItem(FONT_STORAGE_KEY);
      if (isFontScaleId(savedFont)) {
        nextFont = savedFont;
      }
    } catch {
      // ignore storage errors
    }
    setThemeColorState(nextTheme);
    setFontScaleState(nextFont);
    applyRootAttributes(nextTheme, nextFont);
  }, []);

  const setThemeColor = useCallback((next: ThemeColorId) => {
    setThemeColorState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.posTheme = next;
    }
  }, []);

  const setFontScale = useCallback((next: FontScaleId) => {
    setFontScaleState(next);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.fontScale = next;
    }
  }, []);

  const stepFontScale = useCallback(
    (delta: -1 | 1) => {
      const idx = FONT_SCALES.findIndex((f) => f.id === fontScale);
      const nextIdx = Math.min(
        FONT_SCALES.length - 1,
        Math.max(0, (idx === -1 ? 1 : idx) + delta),
      );
      setFontScale(FONT_SCALES[nextIdx].id);
    },
    [fontScale, setFontScale],
  );

  return (
    <ThemePreferencesContext.Provider
      value={{
        themeColor,
        fontScale,
        setThemeColor,
        setFontScale,
        stepFontScale,
      }}
    >
      {children}
    </ThemePreferencesContext.Provider>
  );
}

export function useThemePreferences() {
  return useContext(ThemePreferencesContext);
}
