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
  { id: 'emerald', label: 'Teal', swatch: '#115e59', bgPreview: '#f4f6f5' },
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

const THEME_CSS_VARS: Record<ThemeColorId, Record<string, string>> = {
  emerald: {
    '--pos-bg': '#f4f6f5',
    '--color-brand-50': '#f0fdfa',
    '--color-brand-200': '#99f6e4',
    '--color-brand-600': '#0d9488',
    '--color-brand-700': '#0f766e',
    '--color-brand-800': '#115e59',
    '--color-brand-900': '#134e4a',
    '--color-brand-950': '#042f2e',
  },
  ocean: {
    '--pos-bg': '#f1f5f9',
    '--color-brand-50': '#eff6ff',
    '--color-brand-200': '#bfdbfe',
    '--color-brand-600': '#2563eb',
    '--color-brand-700': '#1d4ed8',
    '--color-brand-800': '#1e40af',
    '--color-brand-900': '#1e3a8a',
    '--color-brand-950': '#172554',
  },
  amber: {
    '--pos-bg': '#faf7f2',
    '--color-brand-50': '#fff7ed',
    '--color-brand-200': '#fed7aa',
    '--color-brand-600': '#ea580c',
    '--color-brand-700': '#c2410c',
    '--color-brand-800': '#9a3412',
    '--color-brand-900': '#7c2d12',
    '--color-brand-950': '#431407',
  },
  rose: {
    '--pos-bg': '#faf5f6',
    '--color-brand-50': '#fff1f2',
    '--color-brand-200': '#fecdd3',
    '--color-brand-600': '#e11d48',
    '--color-brand-700': '#be123c',
    '--color-brand-800': '#9f1239',
    '--color-brand-900': '#881337',
    '--color-brand-950': '#4c0519',
  },
  indigo: {
    '--pos-bg': '#f3f4fa',
    '--color-brand-50': '#eef2ff',
    '--color-brand-200': '#c7d2fe',
    '--color-brand-600': '#4f46e5',
    '--color-brand-700': '#4338ca',
    '--color-brand-800': '#3730a3',
    '--color-brand-900': '#312e81',
    '--color-brand-950': '#1e1b4b',
  },
};

const FONT_PX: Record<FontScaleId, string> = {
  sm: '14px',
  md: '16px',
  lg: '18px',
  xl: '20px',
};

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

function applyThemeToRoot(theme: ThemeColorId) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.posTheme = theme;
  const vars = THEME_CSS_VARS[theme];
  for (const [key, val] of Object.entries(vars)) {
    root.style.setProperty(key, val);
  }
}

function applyFontToRoot(fontScale: FontScaleId) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.fontScale = fontScale;
  root.style.fontSize = FONT_PX[fontScale];
}

function applyRootAttributes(theme: ThemeColorId, fontScale: FontScaleId) {
  applyThemeToRoot(theme);
  applyFontToRoot(fontScale);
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
    applyThemeToRoot(next);
  }, []);

  const setFontScale = useCallback((next: FontScaleId) => {
    setFontScaleState(next);
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    applyFontToRoot(next);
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
