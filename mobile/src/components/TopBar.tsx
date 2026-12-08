'use client';

import { ExternalLink, RefreshCw, UtensilsCrossed } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { AppView, WaiterStaff } from '../types/pos';
import { DisplayControls } from './DisplayControls';
import { FullscreenButton } from './FullscreenButton';
import { LanguageToggle } from './LanguageToggle';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  activeWaiter: WaiterStaff;
  readyCount: number;
  isLiveMode: boolean;
  isSyncing: boolean;
  webAppUrl: string;
  onRefreshSync: () => void;
  onOpenPinModal: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'floor', label: 'Floor Plan' },
  { id: 'order', label: 'Order Entry' },
  { id: 'kitchen', label: 'Kitchen Queue' },
];

export function TopBar({
  activeView,
  onSelectView,
  activeWaiter,
  readyCount,
  isLiveMode,
  isSyncing,
  webAppUrl,
  onRefreshSync,
  onOpenPinModal,
}: TopBarProps) {
  const { t, tv } = useI18n();

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200/90">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <button
            type="button"
            onClick={() => onSelectView('floor')}
            className="flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
          >
            <span className="w-9 h-9 rounded-lg bg-emerald-900 text-white flex items-center justify-center shadow-xs shrink-0">
              <UtensilsCrossed className="w-4 h-4" />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-sm font-bold tracking-tight text-zinc-950">
                {activeWaiter.restaurantName || 'RMS-BMC'}
              </span>
              <span className="block text-[11px] font-medium text-zinc-500">
                {t('Waiter Tablet')}
                {isLiveMode && activeWaiter.businessDate
                  ? ` · ${activeWaiter.businessDate}`
                  : ''}
              </span>
            </span>
          </button>

          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              isLiveMode
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                : 'bg-zinc-100 border-zinc-200 text-zinc-600'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLiveMode ? 'bg-emerald-600' : 'bg-zinc-400'
              }`}
            />
            <span>
              {isLiveMode
                ? `${t('Live')}${activeWaiter.branchName ? ` · ${activeWaiter.branchName}` : ''}`
                : t('Demo Mode')}
            </span>
          </span>
        </div>

        <nav
          aria-label="Primary workspace navigation"
          className="flex items-center gap-1 p-1 bg-zinc-100 rounded-xl border border-zinc-200/70 overflow-x-auto no-scrollbar"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 flex items-center gap-2 transition-all ${
                  isActive
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <span>{t(item.label)}</span>
                {item.id === 'kitchen' && readyCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-900 text-white tabular-nums">
                    {readyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <LanguageToggle isLiveMode={isLiveMode} />
          <DisplayControls />

          {isLiveMode && (
            <button
              type="button"
              onClick={onRefreshSync}
              disabled={isSyncing}
              title={t('Sync from RMS-BMC')}
              aria-label={t('Sync from RMS-BMC')}
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 flex items-center justify-center transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin text-emerald-800' : ''}`}
              />
            </button>
          )}

          <FullscreenButton />

          <a
            href={webAppUrl}
            target="_blank"
            rel="noreferrer"
            title={`${t('Back Office')} (${webAppUrl})`}
            className="hidden xl:inline-flex min-h-[40px] px-3 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700 items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>{t('Back Office')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
          </a>

          <button
            type="button"
            onClick={onOpenPinModal}
            className="min-h-[42px] pl-2 pr-3.5 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 active:scale-[0.99] text-white flex items-center gap-2.5 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-800 text-white font-mono text-xs font-bold flex items-center justify-center">
              {activeWaiter.initials}
            </span>
            <span className="text-left leading-tight">
              <span className="block text-xs font-semibold">
                {activeWaiter.name}
              </span>
              <span className="block text-[10px] text-zinc-400">
                {tv(activeWaiter.role)}
              </span>
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
