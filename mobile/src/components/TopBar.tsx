'use client';

import { ExternalLink, RefreshCw, UtensilsCrossed, Wallet } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { AppView, CashierSessionSummary, WaiterStaff } from '../types/pos';
import { DisplayControls } from './DisplayControls';
import { FullscreenButton } from './FullscreenButton';
import { LanguageToggle } from './LanguageToggle';

interface TopBarProps {
  activeView: AppView;
  allowedViews?: AppView[];
  onSelectView: (view: AppView) => void;
  activeWaiter: WaiterStaff;
  readyCount: number;
  isLiveMode: boolean;
  isSyncing: boolean;
  webAppUrl: string;
  canOperateCash?: boolean;
  cashierSession?: CashierSessionSummary | null;
  onOpenCashSession?: () => void;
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
  allowedViews = ['floor', 'order', 'kitchen'],
  onSelectView,
  activeWaiter,
  readyCount,
  isLiveMode,
  isSyncing,
  webAppUrl,
  canOperateCash = false,
  cashierSession = null,
  onOpenCashSession,
  onRefreshSync,
  onOpenPinModal,
}: TopBarProps) {
  const { t, tv } = useI18n();
  const visibleNavItems = NAV_ITEMS.filter((item) =>
    allowedViews.includes(item.id),
  );
  const homeView = visibleNavItems[0]?.id ?? 'kitchen';

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200/90">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-2.5 lg:py-0 lg:min-h-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => onSelectView(homeView)}
            className="flex items-center gap-2.5 text-left rounded-lg min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
          >
            <span className="relative w-9 h-9 rounded-lg bg-emerald-900 text-white flex items-center justify-center shadow-xs shrink-0">
              <UtensilsCrossed className="w-4 h-4" />
              <span
                aria-hidden="true"
                className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                  isLiveMode ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
            </span>
            <span className="leading-tight min-w-0">
              <span className="block font-display text-sm font-bold tracking-tight text-zinc-950 truncate">
                {activeWaiter.restaurantName || 'RMS-BMC'}
              </span>
              <span className="block text-[11px] font-medium text-zinc-500 truncate">
                {tv(activeWaiter.role) || t('Waiter Tablet')}
                {isLiveMode && activeWaiter.businessDate
                  ? ` · ${activeWaiter.businessDate}`
                  : ''}
              </span>
            </span>
          </button>

          <span
            className={`hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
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
          className="order-last w-full lg:order-none lg:w-auto grid grid-cols-3 lg:flex items-center gap-1 p-1 bg-zinc-100 rounded-xl border border-zinc-200/70 shrink-0"
        >
          {visibleNavItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`min-h-[36px] px-2 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap flex items-center justify-center gap-1.5 sm:gap-2 transition-all ${
                  isActive
                    ? 'bg-emerald-900 text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <span className="truncate">{t(item.label)}</span>
                {item.id === 'kitchen' && readyCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                      isActive
                        ? 'bg-white text-emerald-900'
                        : 'bg-emerald-900 text-white'
                    }`}
                  >
                    {readyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <LanguageToggle isLiveMode={isLiveMode} />
          <DisplayControls />

          {isLiveMode && canOperateCash && onOpenCashSession && (
            <button
              type="button"
              onClick={onOpenCashSession}
              title={t('Cashier Session')}
              className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                cashierSession
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">
                {cashierSession ? t('Session Open') : t('No Open Session')}
              </span>
            </button>
          )}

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
            className="hidden 2xl:inline-flex min-h-[40px] px-3 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700 items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>{t('Back Office')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
          </a>

          <button
            type="button"
            onClick={onOpenPinModal}
            className="min-h-[40px] pl-1.5 pr-2.5 sm:pl-2 sm:pr-3.5 py-1.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 active:scale-[0.99] text-white flex items-center gap-2 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <span className="w-7 h-7 rounded-lg bg-white/20 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
              {activeWaiter.initials}
            </span>
            <span className="text-left leading-tight hidden sm:block">
              <span className="block text-xs font-semibold">
                {activeWaiter.name}
              </span>
              <span className="block text-[10px] text-emerald-50/80">
                {tv(activeWaiter.role)}
              </span>
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
