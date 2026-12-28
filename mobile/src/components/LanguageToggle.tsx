'use client';

import { ChevronDown, Languages } from 'lucide-react';
import { DEFAULT_RMS_API_CONFIG } from '../data/restaurantData';
import { Lang, useI18n } from '../lib/i18n';
import { rmsApiClient } from '../services/rmsApi';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { iconButton } from './ui/kit';

const LANGS: { id: Lang; label: string; short: string }[] = [
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'km', label: 'ខ្មែរ', short: 'ខ្មែរ' },
];

interface LanguageToggleProps {
  isLiveMode?: boolean;
}

export function LanguageToggle({ isLiveMode = false }: LanguageToggleProps) {
  const { lang, setLang, t } = useI18n();

  const handleSelect = (next: Lang) => {
    if (next === lang) return;
    setLang(next);
    if (isLiveMode && rmsApiClient.token) {
      void rmsApiClient.saveLanguage(DEFAULT_RMS_API_CONFIG, next);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={t('Language')}
        aria-label={t('Language')}
        className={iconButton}
      >
        <Languages className="w-4 h-4" />
        <span className="hidden sm:inline text-xs font-semibold">
          {LANGS.find((l) => l.id === lang)?.short}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 hidden sm:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[10rem]">
        {LANGS.map((l) => (
          <DropdownMenuItem
            key={l.id}
            selected={l.id === lang}
            onClick={() => handleSelect(l.id)}
          >
            <span lang={l.id}>{l.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
