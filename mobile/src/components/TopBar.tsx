'use client';

import {
  CalendarClock,
  ChefHat,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  LayoutGrid,
  LogOut,
  RefreshCw,
  Truck,
  UserRoundCog,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { AppView, CashierSessionSummary, WaiterStaff } from '../types/pos';
import { DisplayControls } from './DisplayControls';
import { FullscreenButton } from './FullscreenButton';
import { LanguageToggle } from './LanguageToggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { iconButton } from './ui/kit';

interface TopBarProps {
  activeView: AppView;
  allowedViews?: AppView[];
  onSelectView: (view: AppView) => void;
  activeWaiter: WaiterStaff;
  readyCount: number;
  waitingCount?: number;
  deliveryCount?: number;
  isLiveMode: boolean;
  isSyncing: boolean;
  webAppUrl: string;
  canOperateCash?: boolean;
  cashierSession?: CashierSessionSummary | null;
  onOpenCashSession?: () => void;
  onRefreshSync: () => void;
  onOpenPinModal: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: AppView; label: string; Icon: LucideIcon }[] = [
  { id: 'floor', label: 'Tables', Icon: LayoutGrid },
  { id: 'order', label: 'Order', Icon: ClipboardList },
  { id: 'kitchen', label: 'Kitchen', Icon: ChefHat },
  { id: 'door', label: 'Door', Icon: CalendarClock },
  { id: 'delivery', label: 'Deliveries', Icon: Truck },
  { id: 'drawer', label: 'Cash drawer', Icon: Wallet },
];

/** Name and mark of the system, as on the sign-in page. */
export function Brand({ name, detail }: { name: string; detail: string }) {
  return (
    <span className="flex items-center gap-2.5 min-w-0">
      <span className="w-9 h-9 rounded-xl bg-brand-900 text-white flex items-center justify-center shrink-0">
        <UtensilsCrossed className="w-5 h-5" />
      </span>
      <span className="min-w-0 leading-tight text-left">
        <span className="block text-sm font-bold text-zinc-950 truncate max-w-[8.5rem] sm:max-w-[14rem]">
          {name}
        </span>
        <span className="block text-[11px] text-zinc-500 truncate max-w-[8.5rem] sm:max-w-[14rem]">
          {detail}
        </span>
      </span>
    </span>
  );
}

export function TopBar({
  activeView,
  allowedViews = ['floor', 'order', 'kitchen'],
  onSelectView,
  activeWaiter,
  readyCount,
  waitingCount = 0,
  deliveryCount = 0,
  isLiveMode,
  isSyncing,
  webAppUrl,
  canOperateCash = false,
  cashierSession = null,
  onOpenCashSession,
  onRefreshSync,
  onOpenPinModal,
  onSignOut,
}: TopBarProps) {
  const { t, tv } = useI18n();
  const items = NAV_ITEMS.filter((item) => allowedViews.includes(item.id));
  const counts: Partial<Record<AppView, number>> = {
    kitchen: readyCount,
    door: waitingCount,
    delivery: deliveryCount,
  };
  // More than four screens don't fit beside the buttons on a tablet: they get their own row.
  const ownRow = items.length > 4;
  // The kitchen reads from a distance on black; the frame follows
  const dark = activeView === 'kitchen' ? 'fo-dark !bg-zinc-50' : 'bg-white';
  const drawer = cashierSession ? t('Session Open') : t('No Open Session');

  const nav = (phone: boolean) => (
    <nav
      aria-label={t('Main menu')}
      className={
        phone
          ? `md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-zinc-200 grid grid-flow-col auto-cols-fr pb-[env(safe-area-inset-bottom)] ${dark}`
          : `hidden md:flex items-center gap-1 p-1 rounded-xl bg-zinc-100 ${
              ownRow
                ? 'order-last w-full [&>*]:flex-1 2xl:order-none 2xl:w-auto 2xl:[&>*]:flex-none'
                : ''
            }`
      }
    >
      {items.map(({ id, label, Icon }) => {
        const active = id === activeView;
        const count = counts[id] ?? 0;
        return (
          <button
            key={id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelectView(id)}
            className={
              phone
                ? `relative min-w-0 min-h-[58px] px-0.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                    active ? 'text-brand-800' : 'text-zinc-500'
                  }`
                : `relative min-h-[38px] px-3.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-brand-900 text-white shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`
            }
          >
            <Icon className={phone ? 'w-5 h-5' : 'w-4 h-4'} />
            <span className="max-w-full truncate">{t(phone && id === 'drawer' ? 'Drawer' : label)}</span>
            {count > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums ${
                  phone ? 'absolute top-1 left-1/2 ml-2' : ''
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      <header
        className={`sticky top-0 z-30 border-b border-zinc-200 ${dark}`}
      >
        <div
          className={`px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 sm:gap-3 ${
            ownRow ? 'flex-wrap 2xl:flex-nowrap' : ''
          }`}
        >
          <Brand
            name={activeWaiter.restaurantName || 'RMS-BMC'}
            detail={
              isLiveMode
                ? [activeWaiter.branchName, activeWaiter.businessDate]
                    .filter(Boolean)
                    .join(' · ') || t('Live')
                : t('Demo Mode')
            }
          />
          {nav(false)}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isLiveMode && canOperateCash && onOpenCashSession && (
              <button
                type="button"
                onClick={onOpenCashSession}
                title={drawer}
                aria-label={drawer}
                className={`${iconButton} ${items.length > 1 ? '!hidden sm:!inline-flex' : ''}`}
              >
                <Wallet className="w-4 h-4" />
                <span
                  className={`w-2 h-2 rounded-full ${
                    cashierSession ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="hidden xl:inline text-xs font-semibold whitespace-nowrap">
                  {drawer}
                </span>
              </button>
            )}
            <LanguageToggle isLiveMode={isLiveMode} />
            <DisplayControls />
            {isLiveMode && (
              <button
                type="button"
                onClick={onRefreshSync}
                disabled={isSyncing}
                title={t('Sync from RMS-BMC')}
                aria-label={t('Sync from RMS-BMC')}
                className={`${iconButton} !hidden md:!inline-flex`}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncing ? 'animate-spin text-brand-800' : ''}`}
                />
              </button>
            )}
            <FullscreenButton />
            <DropdownMenu>
              <DropdownMenuTrigger
                title={t('Account')}
                aria-label={t('Account')}
                className={iconButton}
              >
                <span className="w-6 h-6 -mx-1 sm:mx-0 rounded-full bg-brand-900 text-white text-[11px] font-bold flex items-center justify-center">
                  {activeWaiter.initials.slice(0, 1)}
                </span>
                <span className="hidden lg:inline text-xs font-semibold max-w-[8rem] truncate">
                  {activeWaiter.name}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 hidden sm:block" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[15rem]">
                <div className="px-2.5 py-2">
                  <p className="text-sm font-semibold text-zinc-950">
                    {activeWaiter.name}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {tv(activeWaiter.role)}
                  </p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onOpenPinModal}>
                  <span className="inline-flex items-center gap-2">
                    <UserRoundCog className="w-4 h-4" /> {t('Switch person')}
                  </span>
                </DropdownMenuItem>
                {isLiveMode && (
                  <DropdownMenuItem onClick={onRefreshSync}>
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="w-4 h-4" />{' '}
                      {t('Sync from RMS-BMC')}
                    </span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => window.open(webAppUrl, '_blank', 'noopener')}
                >
                  <span className="inline-flex items-center gap-2">
                    <ExternalLink className="w-4 h-4" /> {t('Back Office')}
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onSignOut}>
                  <span className="inline-flex items-center gap-2 text-red-700">
                    <LogOut className="w-4 h-4" /> {t('Sign out')}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      {items.length > 1 && nav(true)}
    </>
  );
}
