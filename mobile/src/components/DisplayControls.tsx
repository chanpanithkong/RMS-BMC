'use client';

import { Check, ChevronDown, Palette } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  FONT_SCALES,
  THEME_PRESETS,
  useThemePreferences,
} from '../lib/themePreferences';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';

export function DisplayControls() {
  const { t } = useI18n();
  const { themeColor, setThemeColor, fontScale, setFontScale } =
    useThemePreferences();

  const activeTheme =
    THEME_PRESETS.find((p) => p.id === themeColor) ?? THEME_PRESETS[0];
  const activeFont =
    FONT_SCALES.find((f) => f.id === fontScale) ?? FONT_SCALES[1];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={t('Theme Color')}
        aria-label={t('Theme Color')}
        className="min-h-[40px] px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center gap-1.5 shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
          style={{ backgroundColor: activeTheme.swatch }}
        />
        <Palette className="w-3.5 h-3.5 text-zinc-500 hidden sm:block" />
        <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64 p-3 space-y-2.5">
        <div>
          <DropdownMenuLabel className="px-0 pt-0 pb-2">
            {t('Theme Color')}
          </DropdownMenuLabel>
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
                  className={`flex items-center justify-center p-2 rounded-lg border transition-all ${
                    selected
                      ? 'border-emerald-900 bg-emerald-50 shadow-2xs'
                      : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full flex items-center justify-center border border-black/15"
                    style={{ backgroundColor: preset.swatch }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-white" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <DropdownMenuSeparator />

        <div>
          <div className="flex items-center justify-between mb-2">
            <DropdownMenuLabel className="p-0">
              {t('Font Size')}
            </DropdownMenuLabel>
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
                  className={`min-h-[34px] px-2 py-1 rounded-md text-xs font-semibold border transition-colors ${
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
