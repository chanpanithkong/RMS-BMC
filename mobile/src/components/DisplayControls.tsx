'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Palette, Type } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  FONT_SCALES,
  THEME_PRESETS,
  useThemePreferences,
} from '../lib/themePreferences';

export function DisplayControls() {
  const { t } = useI18n();
  const { themeColor, setThemeColor, fontScale, setFontScale, stepFontScale } =
    useThemePreferences();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeTheme =
    THEME_PRESETS.find((p) => p.id === themeColor) ?? THEME_PRESETS[0];
  const activeFont =
    FONT_SCALES.find((f) => f.id === fontScale) ?? FONT_SCALES[1];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-1.5">
      {/* Inline Font Resize pill beside Locale */}
      <div
        role="group"
        aria-label={t('Font Size')}
        className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200 bg-white shadow-2xs"
      >
        <span className="pl-2 pr-1 text-zinc-400 hidden sm:inline-flex">
          <Type className="w-3.5 h-3.5" />
        </span>
        <button
          type="button"
          onClick={() => stepFontScale(-1)}
          disabled={fontScale === 'sm'}
          title={t('Decrease font size')}
          aria-label={t('Decrease font size')}
          className="min-h-[34px] px-2 py-1 rounded-lg text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
        >
          A-
        </button>
        <button
          type="button"
          onClick={() => setFontScale('md')}
          title={t('Reset font size')}
          aria-label={t('Reset font size')}
          className="hidden sm:inline-flex min-h-[34px] px-1.5 py-1 rounded-lg font-mono text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 transition-colors tabular-nums"
        >
          {activeFont.shortLabel}
        </button>
        <button
          type="button"
          onClick={() => stepFontScale(1)}
          disabled={fontScale === 'xl'}
          title={t('Increase font size')}
          aria-label={t('Increase font size')}
          className="min-h-[34px] px-2 py-1 rounded-lg text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
        >
          A+
        </button>
      </div>

      {/* Theme Color Swatch Button + Popover */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={t('Theme Color')}
        aria-label={t('Theme Color')}
        className="min-h-[40px] px-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center gap-1.5 shadow-2xs transition-colors"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
          style={{ backgroundColor: activeTheme.swatch }}
        />
        <Palette className="w-3.5 h-3.5 text-zinc-500 hidden sm:block" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] w-64 rounded-2xl border border-zinc-200 bg-white shadow-lg p-3.5 z-50 space-y-3.5"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
              {t('Theme Color')}
            </p>
            <div className="grid grid-cols-5 gap-2">
              {THEME_PRESETS.map((preset) => {
                const selected = preset.id === themeColor;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setThemeColor(preset.id)}
                    title={t(preset.label)}
                    aria-label={t(preset.label)}
                    aria-pressed={selected}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all ${
                      selected
                        ? 'border-zinc-950 bg-zinc-50 shadow-2xs'
                        : 'border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center border border-black/15"
                      style={{ backgroundColor: preset.swatch }}
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-white" />}
                    </span>
                    <span className="text-[10px] font-medium text-zinc-700 truncate max-w-full">
                      {t(preset.label)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {t('Font Size')}
              </p>
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                {activeFont.percent}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {FONT_SCALES.map((opt) => {
                const selected = opt.id === fontScale;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFontScale(opt.id)}
                    aria-pressed={selected}
                    className={`min-h-[34px] px-2 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-emerald-900 border-emerald-900 text-white'
                        : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
