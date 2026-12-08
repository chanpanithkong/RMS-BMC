'use client';

import { Languages } from 'lucide-react';
import { DEFAULT_RMS_API_CONFIG } from '../data/restaurantData';
import { Lang, useI18n } from '../lib/i18n';
import { rmsApiClient } from '../services/rmsApi';

interface LanguageToggleProps {
  isLiveMode?: boolean;
}

export function LanguageToggle({ isLiveMode = false }: LanguageToggleProps) {
  const { lang, setLang } = useI18n();

  const handleSelect = (next: Lang) => {
    if (next === lang) return;
    setLang(next);
    if (isLiveMode && rmsApiClient.token) {
      void rmsApiClient.saveLanguage(DEFAULT_RMS_API_CONFIG, next);
    }
  };

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200 bg-white shadow-2xs"
    >
      <span className="pl-2 pr-1 text-zinc-400 hidden sm:inline-flex">
        <Languages className="w-3.5 h-3.5" />
      </span>
      <button
        type="button"
        onClick={() => handleSelect('en')}
        aria-pressed={lang === 'en'}
        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
          lang === 'en'
            ? 'bg-emerald-900 text-white'
            : 'text-zinc-600 hover:text-zinc-950'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => handleSelect('km')}
        aria-pressed={lang === 'km'}
        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
          lang === 'km'
            ? 'bg-emerald-900 text-white'
            : 'text-zinc-600 hover:text-zinc-950'
        }`}
      >
        ខ្មែរ
      </button>
    </div>
  );
}
