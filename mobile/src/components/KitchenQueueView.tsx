'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowUpToLine,
  Ban,
  Bell,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  History,
  Layers,
  Recycle,
  Search,
  Trash2,
  Undo2,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { Spinner, useBusy } from '../lib/useBusy';
import {
  KitchenHistoryEntry,
  KitchenStationInfo,
  KitchenTicket,
  MenuItem,
  OrderLineItem,
  TicketStatus,
} from '../types/pos';

interface KitchenQueueViewProps {
  tickets: KitchenTicket[];
  stations: KitchenStationInfo[];
  menuItems: MenuItem[];
  isLiveMode: boolean;
  canOperateKitchen: boolean;
  canManageKitchen: boolean;
  canServeOrders: boolean;
  canManageAvailability: boolean;
  canRecordWastage: boolean;
  onUpdateTicketStatus: (
    ticketId: string,
    nextStatus: TicketStatus,
  ) => Promise<void> | void;
  onToggleItemStatus: (
    ticketId: string,
    item: OrderLineItem,
  ) => Promise<void> | void;
  onTogglePriority: (
    ticketId: string,
    nextPriority: number,
  ) => Promise<void> | void;
  onRecallTicket: (ticketId: string) => Promise<void> | void;
  onLoadHistory: (stationCode?: string) => Promise<KitchenHistoryEntry[]>;
  onRecordWaste: (
    itemId: string,
    outcome: 'Wastage' | 'Reusable',
  ) => Promise<void> | void;
  onToggleMenuAvailability: (
    itemId: string,
    available: boolean,
    reason?: string,
  ) => Promise<void> | void;
}

const STATUS_FILTERS: ('all' | TicketStatus)[] = [
  'all',
  'queued',
  'preparing',
  'ready',
  'served',
  'completed',
];

function playKitchenChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    playTone(880, now, 0.12);
    playTone(1174.66, now + 0.13, 0.18);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // Ignore Web Audio errors when autoplay is blocked
  }
}

function formatPrepDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

function getTicketStatusLabel(status: TicketStatus) {
  switch (status) {
    case 'queued':
      return {
        label: 'Queued',
        badgeClass: 'bg-zinc-100 text-zinc-700',
        borderClass: 'border-zinc-200',
        stripeClass: 'bg-zinc-400',
        Icon: Clock,
      };
    case 'preparing':
      return {
        label: 'Preparing',
        badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
        borderClass: 'border-amber-200',
        stripeClass: 'bg-amber-500',
        Icon: ChefHat,
      };
    case 'ready':
      return {
        label: 'Ready at Pass',
        badgeClass: 'bg-emerald-50 text-emerald-900 border border-emerald-200',
        borderClass: 'border-emerald-600/70',
        stripeClass: 'bg-emerald-700',
        Icon: Bell,
      };
    case 'served':
      return {
        label: 'Served',
        badgeClass: 'bg-sky-50 text-sky-900 border border-sky-200',
        borderClass: 'border-sky-200',
        stripeClass: 'bg-sky-500',
        Icon: CheckCircle2,
      };
    case 'completed':
      return {
        label: 'Completed',
        badgeClass: 'bg-zinc-100 text-zinc-600 border border-zinc-200',
        borderClass: 'border-zinc-200',
        stripeClass: 'bg-zinc-300',
        Icon: CheckCircle2,
      };
  }
}

export function KitchenQueueView({
  tickets,
  stations,
  menuItems,
  isLiveMode,
  canOperateKitchen,
  canManageKitchen,
  canServeOrders,
  canManageAvailability,
  canRecordWastage,
  onUpdateTicketStatus,
  onToggleItemStatus,
  onTogglePriority,
  onRecallTicket,
  onLoadHistory,
  onRecordWaste,
  onToggleMenuAvailability,
}: KitchenQueueViewProps) {
  const { lang, t, tv } = useI18n();
  const [tabMode, setTabMode] = useState<'active' | 'history'>('active');
  const [stationFilter, setStationFilter] = useState<string>('ALL');
  const [filter, setFilter] = useState<'all' | TicketStatus>('all');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [historyRows, setHistoryRows] = useState<KitchenHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [stockSearch, setStockSearch] = useState('');
  const [reasonTargetId, setReasonTargetId] = useState<string | null>(null);
  const [reasonInput, setReasonInput] = useState<string>('Sold out');
  const { run, is: isBusy } = useBusy();

  const seenIdsRef = useRef<Set<string> | null>(null);

  // Chime when new kitchen tickets arrive after initial load
  useEffect(() => {
    const activeIds = new Set(
      tickets
        .filter((tk) => tk.status === 'queued' || tk.status === 'preparing')
        .map((tk) => tk.id),
    );
    if (seenIdsRef.current === null) {
      seenIdsRef.current = activeIds;
      return;
    }
    let hasNew = false;
    for (const id of activeIds) {
      if (!seenIdsRef.current.has(id)) {
        hasNew = true;
        break;
      }
    }
    seenIdsRef.current = activeIds;
    if (hasNew && soundEnabled) {
      playKitchenChime();
    }
  }, [tickets, soundEnabled]);

  useEffect(() => {
    if (tabMode !== 'history') return;
    let active = true;
    setHistoryLoading(true);
    void onLoadHistory(stationFilter)
      .then((rows) => {
        if (active) setHistoryRows(rows);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tabMode, stationFilter, onLoadHistory]);

  const stationCodes = useMemo(() => {
    if (stations.length > 0) {
      return stations.filter((s) => s.isActive).map((s) => s.code);
    }
    return Array.from(
      new Set(
        tickets
          .map((tk) => tk.stationCode)
          .filter((code): code is string => Boolean(code)),
      ),
    );
  }, [stations, tickets]);

  const stationFilteredTickets = useMemo(() => {
    if (stationFilter === 'ALL') return tickets;
    return tickets.filter(
      (tk) =>
        tk.stationCode === stationFilter ||
        (!tk.stationCode &&
          tk.items.some((it) => it.stationCode === stationFilter)),
    );
  }, [tickets, stationFilter]);

  const filteredTickets = useMemo(() => {
    const list = stationFilteredTickets.filter((ticket) => {
      if (filter === 'all') {
        return ticket.status !== 'served' && ticket.status !== 'completed';
      }
      return ticket.status === filter;
    });
    return [...list].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }, [stationFilteredTickets, filter]);

  const allDayCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tk of stationFilteredTickets) {
      if (tk.status === 'served' || tk.status === 'completed') continue;
      for (const item of tk.items) {
        const st =
          item.itemStatus ??
          (tk.status === 'queued'
            ? 'Sent'
            : tk.status === 'preparing'
              ? 'InPreparation'
              : 'Ready');
        if (st === 'Sent' || st === 'InPreparation') {
          counts.set(item.name, (counts.get(item.name) ?? 0) + item.quantity);
        }
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [stationFilteredTickets]);

  const filteredMenuStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.nameKm ?? '').toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q)
      );
    });
  }, [menuItems, stockSearch]);

  const readyCount = stationFilteredTickets.filter(
    (tk) => tk.status === 'ready',
  ).length;
  const preparingCount = stationFilteredTickets.filter(
    (tk) => tk.status === 'preparing' || tk.status === 'queued',
  ).length;
  const openCount = stationFilteredTickets.filter(
    (tk) => tk.status !== 'served' && tk.status !== 'completed',
  ).length;

  // Same station and status rules as the list below, so each number matches what the button shows
  const statusCounts: Record<'all' | TicketStatus, number> = {
    all: openCount,
    queued: 0,
    preparing: 0,
    ready: 0,
    served: 0,
    completed: 0,
  };
  for (const tk of stationFilteredTickets) statusCounts[tk.status] += 1;

  const soldOutCount = menuItems.filter((m) => !m.available).length;

  return (
    <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            {t('Kitchen Pass & Active Tickets')}
          </h1>
          <p className="text-sm text-zinc-500 mt-1 tabular-nums">
            {t(
              '{ready} ready for pickup · {preparing} active on kitchen line · {total} open tickets',
              {
                ready: readyCount,
                preparing: preparingCount,
                total: openCount,
              },
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-pressed={soundEnabled}
            title={soundEnabled ? t('Sound On') : t('Sound Muted')}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              soundEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>{soundEnabled ? t('Sound On') : t('Sound Muted')}</span>
          </button>

          {canManageAvailability && menuItems.length > 0 && (
            <button
              type="button"
              onClick={() => setIsStockModalOpen(true)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                soldOutCount > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{t('86 Menu Stock')}</span>
              {soldOutCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-700 text-white font-mono text-[10px] tabular-nums">
                  {soldOutCount}
                </span>
              )}
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setTabMode('active')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                tabMode === 'active'
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t('Active')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTabMode('history')}
              className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                tabMode === 'history'
                  ? 'bg-emerald-900 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{t('History')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Station & Status Filter Row */}
      {(stationCodes.length > 0 || tabMode === 'active') && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          {stationCodes.length > 0 ? (
            <div
              role="tablist"
              aria-label={t('All Stations')}
              className="flex flex-wrap items-center gap-1.5 max-w-full"
            >
              <button
                type="button"
                onClick={() => setStationFilter('ALL')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 transition-all ${
                  stationFilter === 'ALL'
                    ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                    : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                }`}
              >
                <span>{t('All Stations')}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    stationFilter === 'ALL'
                      ? 'text-emerald-50/80'
                      : 'text-zinc-400'
                  }`}
                >
                  {
                    tickets.filter(
                      (tk) =>
                        tk.status !== 'served' && tk.status !== 'completed',
                    ).length
                  }
                </span>
              </button>
              {stationCodes.map((code) => {
                const active = stationFilter === code;
                const count = tickets.filter(
                  (tk) =>
                    tk.status !== 'served' &&
                    tk.status !== 'completed' &&
                    (tk.stationCode === code ||
                      (!tk.stationCode &&
                        tk.items.some((it) => it.stationCode === code))),
                ).length;
                const stName =
                  stations.find((s) => s.code === code)?.name ?? code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setStationFilter(code)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 transition-all ${
                      active
                        ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <span className="font-mono">{code}</span>
                    {stName !== code && (
                      <span className="hidden sm:inline font-normal opacity-80">
                        {stName}
                      </span>
                    )}
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-emerald-50/80' : 'text-zinc-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {tabMode === 'active' && (
            <div
              role="tablist"
              aria-label="Filter tickets by kitchen status"
              className="flex flex-wrap items-center gap-1 p-1 bg-zinc-200/70 rounded-xl max-w-full"
            >
              {STATUS_FILTERS.map((status) => {
                const active = filter === status;
                const labelMap: Record<'all' | TicketStatus, string> = {
                  all: 'All Tickets',
                  queued: 'Queued',
                  preparing: 'Preparing',
                  ready: 'Ready',
                  served: 'Served',
                  completed: 'Completed',
                };
                const count = statusCounts[status];
                const countClass: Record<'all' | TicketStatus, string> = {
                  all: 'bg-zinc-800 text-white',
                  queued: 'bg-rose-600 text-white',
                  preparing: 'bg-amber-700 text-white',
                  ready: 'bg-emerald-800 text-white',
                  served: 'bg-zinc-300 text-zinc-800',
                  completed: 'bg-zinc-300 text-zinc-800',
                };
                return (
                  <button
                    key={status}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(status)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-white text-zinc-950 shadow-xs'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    <span>{t(labelMap[status])}</span>
                    <span
                      className={`min-w-[20px] px-1.5 py-0.5 rounded-full text-center font-mono text-[11px] font-semibold leading-none tabular-nums ${
                        count > 0 ? countClass[status] : 'text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tabMode === 'active' ? (
        <>
          {/* All-Day Prep Batch Summary */}
          {allDayCounts.length > 0 && (
            <section className="bg-white border border-zinc-200/90 rounded-2xl px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 whitespace-nowrap shrink-0 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-emerald-800" />
                {t('All-Day Summary')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {allDayCounts.map(([dishName, qty]) => (
                  <span
                    key={dishName}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-950 whitespace-nowrap"
                  >
                    <span className="font-mono font-bold tabular-nums text-emerald-900">
                      {qty}×
                    </span>
                    <span>{dishName}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {filteredTickets.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center shadow-2xs">
              <Utensils className="w-6 h-6 text-zinc-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                {t('No kitchen tickets in this stage')}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {t(
                  'Fire an order from Order Entry to send tickets to kitchen stations.',
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredTickets.map((ticket) => {
                const meta = getTicketStatusLabel(ticket.status);
                const StatusIcon = meta.Icon;
                const warnMins = ticket.warnMinutes ?? 10;
                const critMins = ticket.criticalMinutes ?? 20;
                const isFinished =
                  ticket.status === 'served' || ticket.status === 'completed';
                const isCrit = !isFinished && ticket.elapsedMinutes >= critMins;
                const isWarn =
                  !isFinished && !isCrit && ticket.elapsedMinutes >= warnMins;
                const isRush = (ticket.priority ?? 0) > 0;
                const canServeThis =
                  canServeOrders &&
                  (ticket.status === 'ready' ||
                    ticket.items.some((i) => i.itemStatus === 'Ready'));

                const borderClass = isCrit
                  ? 'border-red-500 ring-1 ring-red-500/40'
                  : isWarn
                    ? 'border-amber-400'
                    : isRush
                      ? 'border-orange-400'
                      : meta.borderClass;
                const stripeClass = isCrit
                  ? 'bg-red-600'
                  : isWarn
                    ? 'bg-amber-500'
                    : isRush
                      ? 'bg-orange-500'
                      : meta.stripeClass;

                return (
                  <article
                    key={ticket.id}
                    aria-busy={isBusy(ticket.id)}
                    className={`relative overflow-hidden bg-white border ${borderClass} rounded-2xl shadow-2xs flex flex-col justify-between ${
                      isBusy(ticket.id) ? 'pos-card-working' : ''
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-0 right-0 h-1.5 ${
                        isBusy(ticket.id) ? 'pos-stripe-working' : stripeClass
                      }`}
                    />

                    <div>
                      <div
                        className={`px-5 pt-4 pb-3.5 border-b border-zinc-200 flex items-start justify-between gap-3 ${
                          isCrit
                            ? 'bg-red-50/70'
                            : isWarn
                              ? 'bg-amber-50/60'
                              : ''
                        }`}
                      >
                        <div>
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <span className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
                              {ticket.tableNumber}
                            </span>
                            <span className="font-mono text-xs text-zinc-500 tabular-nums">
                              {ticket.ticketNumber}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                            <span>
                              {ticket.waiterName} · {t('Fired')}{' '}
                              {ticket.firedAt || '—'} ·
                            </span>
                            <span
                              className={
                                isCrit
                                  ? 'text-red-700 font-bold'
                                  : isWarn
                                    ? 'text-amber-700 font-semibold'
                                    : ''
                              }
                            >
                              {ticket.elapsedMinutes}m{' '}
                              {isCrit
                                ? `(${t('CRITICAL')})`
                                : isWarn
                                  ? `(${t('LATE')})`
                                  : ''}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {canManageKitchen && !ticket.isSyntheticPass && (
                            <button
                              type="button"
                              disabled={isBusy(ticket.id)}
                              onClick={() => {
                                void run(ticket.id, 'rush', () =>
                                  onTogglePriority(ticket.id, isRush ? 0 : 5),
                                );
                              }}
                              title={isRush ? t('Unrush') : t('Rush')}
                              className={`min-h-[28px] px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                                isRush
                                  ? 'bg-orange-500 border-orange-500 text-white'
                                  : 'bg-white border-zinc-200 text-zinc-600 hover:border-orange-400 hover:text-orange-700'
                              }`}
                            >
                              {isBusy(ticket.id, 'rush') ? (
                                <Spinner className="w-3 h-3" />
                              ) : (
                                <ArrowUpToLine className="w-3 h-3" />
                              )}
                              <span>{t('Rush')}</span>
                            </button>
                          )}

                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            <StatusIcon className="w-3.5 h-3.5" />
                            <span>{t(meta.label)}</span>
                          </span>
                        </div>
                      </div>

                      {isRush && (
                        <div className="bg-orange-500 text-white px-5 py-1 text-[11px] font-bold tracking-wider uppercase flex items-center gap-1.5">
                          <ArrowUpToLine className="w-3.5 h-3.5" />
                          <span>{t('RUSH')}</span>
                        </div>
                      )}

                      {ticket.isModified && (
                        <div className="bg-sky-600 text-white px-5 py-1 text-[11px] font-bold tracking-wider uppercase">
                          {t('ORDER MODIFIED')}
                        </div>
                      )}

                      <div className="px-5 py-3.5 divide-y divide-zinc-100">
                        {ticket.items.map((item) => {
                          const st = item.itemStatus ?? 'Sent';
                          const isCancelled = st === 'Cancelled';
                          const isItemReady = st === 'Ready';
                          const isItemCooking = st === 'InPreparation';
                          const canTapItem =
                            canOperateKitchen &&
                            !ticket.isSyntheticPass &&
                            (st === 'Sent' || st === 'InPreparation');
                          const needsWasteDecision =
                            isCancelled &&
                            item.voidType === 'AfterPreparation' &&
                            !item.wasteOutcome &&
                            canRecordWastage;

                          return (
                            <div
                              key={item.lineId}
                              className={`py-2.5 first:pt-0 rounded-lg transition-colors ${
                                isItemReady
                                  ? 'bg-emerald-50/70 px-2.5 -mx-2.5 my-1'
                                  : isItemCooking
                                    ? 'bg-amber-50/40 px-2.5 -mx-2.5 my-1'
                                    : ''
                              }`}
                            >
                              <button
                                type="button"
                                disabled={!canTapItem || isBusy(item.lineId)}
                                onClick={() => {
                                  if (!canTapItem) return;
                                  void run(item.lineId, 'item', () =>
                                    onToggleItemStatus(ticket.id, item),
                                  );
                                }}
                                className={`w-full text-left flex items-baseline justify-between gap-3 ${
                                  canTapItem
                                    ? 'cursor-pointer hover:opacity-85'
                                    : 'cursor-default'
                                }`}
                              >
                                <p
                                  className={`text-sm font-semibold ${
                                    isCancelled
                                      ? 'line-through text-zinc-400'
                                      : 'text-zinc-950'
                                  }`}
                                >
                                  <span className="font-mono text-xs text-zinc-500 mr-2 tabular-nums">
                                    {item.quantity}x
                                  </span>
                                  {item.name}
                                </p>
                                <span
                                  className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 px-1.5 py-0.5 rounded ${
                                    isItemReady
                                      ? 'bg-emerald-900 text-white'
                                      : isItemCooking
                                        ? 'bg-amber-100 text-amber-900'
                                        : isCancelled
                                          ? 'bg-red-50 text-red-700'
                                          : 'text-zinc-500'
                                  }`}
                                >
                                  {isBusy(item.lineId, 'item') && (
                                    <Spinner className="w-3 h-3 inline mr-1 align-[-2px]" />
                                  )}
                                  S{item.seatNumber} ·{' '}
                                  {isItemCooking
                                    ? t('Cooking')
                                    : tv(item.itemStatus ?? item.course)}
                                </span>
                              </button>

                              {item.selectedModifiers.length > 0 && (
                                <p className="text-xs font-medium text-amber-900 pl-6 mt-0.5">
                                  {item.selectedModifiers
                                    .map((m) =>
                                      lang === 'km' && m.labelKm
                                        ? m.labelKm
                                        : m.label,
                                    )
                                    .join(', ')}
                                </p>
                              )}

                              {item.isAllergy && (
                                <div className="ml-6 mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-bold">
                                  <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    {t('Allergy')}
                                    {item.notes ? `: ${item.notes}` : ''}
                                  </span>
                                </div>
                              )}

                              {!item.isAllergy && item.notes && (
                                <p className="text-xs text-amber-800 pl-6 mt-0.5">
                                  {t('Note:')} {item.notes}
                                </p>
                              )}

                              {item.holdCourse && (
                                <p className="text-xs text-amber-700 pl-6 mt-0.5 font-medium">
                                  {t('Hold course')}
                                </p>
                              )}

                              {needsWasteDecision && (
                                <div className="ml-6 mt-2 p-2.5 rounded-xl bg-red-50 border border-red-200 space-y-2">
                                  <p className="text-[11px] font-semibold text-red-900">
                                    {t('Prepared Item Cancelled')}
                                  </p>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={isBusy(item.lineId)}
                                      onClick={() => {
                                        void run(item.lineId, 'wastage', () =>
                                          onRecordWaste(item.lineId, 'Wastage'),
                                        );
                                      }}
                                      className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                                    >
                                      {isBusy(item.lineId, 'wastage') ? (
                                        <Spinner className="w-3.5 h-3.5" />
                                      ) : (
                                        <Trash2 className="w-3.5 h-3.5" />
                                      )}
                                      <span>{t('Wastage')}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy(item.lineId)}
                                      onClick={() => {
                                        void run(item.lineId, 'reusable', () =>
                                          onRecordWaste(
                                            item.lineId,
                                            'Reusable',
                                          ),
                                        );
                                      }}
                                      className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-800 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-semibold inline-flex items-center justify-center gap-1"
                                    >
                                      {isBusy(item.lineId, 'reusable') ? (
                                        <Spinner className="w-3.5 h-3.5" />
                                      ) : (
                                        <Recycle className="w-3.5 h-3.5" />
                                      )}
                                      <span>{t('Reusable')}</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {isCancelled && item.wasteOutcome && (
                                <p className="text-[11px] text-zinc-500 pl-6 mt-1">
                                  {t('Recorded: {outcome}', {
                                    outcome: tv(item.wasteOutcome),
                                  })}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="px-5 py-4 border-t border-zinc-200 bg-zinc-50/80 flex items-center justify-between gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums">
                        {ticket.subtotal > 0
                          ? `$${ticket.subtotal.toFixed(2)}`
                          : '—'}
                      </span>

                      <div className="flex items-center gap-2 flex-wrap">
                        {ticket.status === 'queued' && canOperateKitchen && (
                          <button
                            type="button"
                            disabled={isBusy(ticket.id)}
                            onClick={() => {
                              void run(ticket.id, 'preparing', () =>
                                onUpdateTicketStatus(ticket.id, 'preparing'),
                              );
                            }}
                            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-800 transition-colors inline-flex items-center justify-center gap-1.5 disabled:cursor-wait"
                            aria-busy={isBusy(ticket.id, 'preparing')}
                          >
                            {isBusy(ticket.id, 'preparing') && <Spinner />}
                            <span>
                              {isBusy(ticket.id, 'preparing')
                                ? t('Starting...')
                                : t('Start Preparing')}
                            </span>
                          </button>
                        )}
                        {(ticket.status === 'queued' ||
                          ticket.status === 'preparing') &&
                          canOperateKitchen &&
                          !ticket.isSyntheticPass && (
                            <button
                              type="button"
                              disabled={isBusy(ticket.id)}
                              onClick={() => {
                                void run(ticket.id, 'ready', () =>
                                  onUpdateTicketStatus(ticket.id, 'ready'),
                                );
                              }}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shadow-xs inline-flex items-center justify-center gap-1.5 disabled:cursor-wait"
                              aria-busy={isBusy(ticket.id, 'ready')}
                            >
                              {isBusy(ticket.id, 'ready') && <Spinner />}
                              <span>
                                {isBusy(ticket.id, 'ready')
                                  ? t('Marking ready...')
                                  : t('Bump / Ready')}
                              </span>
                            </button>
                          )}
                        {(ticket.status === 'queued' ||
                          ticket.status === 'preparing') &&
                          !canOperateKitchen && (
                            <span className="text-xs text-zinc-500">
                              {t('Preparing in kitchen')}
                            </span>
                          )}
                        {canServeThis && (
                          <button
                            type="button"
                            disabled={isBusy(ticket.id)}
                            onClick={() => {
                              void run(ticket.id, 'served', () =>
                                onUpdateTicketStatus(ticket.id, 'served'),
                              );
                            }}
                            className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shadow-xs inline-flex items-center justify-center gap-1.5 disabled:cursor-wait"
                            aria-busy={isBusy(ticket.id, 'served')}
                          >
                            {isBusy(ticket.id, 'served') && <Spinner />}
                            <span>
                              {isBusy(ticket.id, 'served')
                                ? t('Saving...')
                                : t('Confirm Served')}
                            </span>
                          </button>
                        )}
                        {ticket.status === 'served' && (
                          <span className="text-xs font-medium text-sky-800">
                            {t('Delivered')} · {t('Unpaid')}
                          </span>
                        )}
                        {ticket.status === 'completed' && (
                          <span className="text-xs font-medium text-zinc-500">
                            {t('Paid & Completed')}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <section className="space-y-4">
          {historyLoading ? (
            <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center text-sm text-zinc-500">
              {t('Checking RMS-BMC session...')}
            </div>
          ) : historyRows.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center shadow-2xs">
              <History className="w-6 h-6 text-zinc-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-zinc-900">
                {t('No bumped tickets yet today.')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {historyRows.map((entry) => (
                <article
                  key={entry.ticketId}
                  className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-base font-bold text-zinc-950">
                        {entry.where} · #{entry.orderNo}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-zinc-100 font-mono text-[11px] font-semibold text-zinc-700">
                        {entry.stationCode} #{entry.ticketNo}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 leading-relaxed">
                      {entry.items || '—'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-zinc-500 tabular-nums">
                      {t('Prep {time}', {
                        time: formatPrepDuration(entry.prepSeconds),
                      })}
                    </span>
                    {canOperateKitchen && entry.orderOpen && isLiveMode && (
                      <button
                        type="button"
                        disabled={isBusy(entry.ticketId)}
                        onClick={() => {
                          void run(entry.ticketId, 'recall', async () => {
                            await onRecallTicket(entry.ticketId);
                            setTabMode('active');
                          });
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg border border-emerald-800 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {isBusy(entry.ticketId, 'recall') ? (
                          <Spinner className="w-3.5 h-3.5" />
                        ) : (
                          <Undo2 className="w-3.5 h-3.5" />
                        )}
                        <span>{t('Recall')}</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 86 Menu Availability Drawer / Modal for Kitchen Managers */}
      {isStockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('86 Menu Stock')}
          className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Ban className="w-4 h-4 text-emerald-800" />
                <h2 className="text-base font-bold text-zinc-950">
                  {t('86 Menu Stock')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsStockModalOpen(false)}
                aria-label="Close"
                className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-zinc-100 flex items-center justify-center text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-zinc-100 bg-zinc-50/70">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder={t('Search dish or code...')}
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm border border-zinc-200 rounded-xl bg-white text-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-800"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 px-5">
              {filteredMenuStock.map((item) => {
                const label =
                  lang === 'km' && item.nameKm ? item.nameKm : item.name;
                const isPickingReason =
                  item.available && reasonTargetId === item.id;
                return (
                  <div key={item.id} className="py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-950 truncate">
                          {label}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {item.sku} · {tv(item.category)}
                          {item.stationCode ? ` · ${item.stationCode}` : ''}
                        </p>
                        {!item.available && (
                          <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-800">
                            <Ban className="w-3 h-3 shrink-0" />
                            <span>
                              {item.unavailableReason || t('Sold out')}
                            </span>
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy(item.id)}
                        onClick={() => {
                          if (item.available) {
                            setReasonTargetId(item.id);
                            setReasonInput('Sold out');
                            return;
                          }
                          setReasonTargetId(null);
                          setReasonInput('Sold out');
                          void run(item.id, 'available', () =>
                            onToggleMenuAvailability(item.id, true),
                          );
                        }}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                          item.available
                            ? 'border border-red-200 bg-red-50 hover:bg-red-100 text-red-800'
                            : 'bg-emerald-900 hover:bg-emerald-800 text-white'
                        }`}
                      >
                        {item.available ? (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>{t('Mark Sold Out (86)')}</span>
                          </>
                        ) : (
                          <>
                            {isBusy(item.id, 'available') ? (
                              <Spinner className="w-3.5 h-3.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>{t('Mark Available')}</span>
                          </>
                        )}
                      </button>
                    </div>

                    {isPickingReason && (
                      <div className="rounded-xl border border-red-200 bg-red-50/50 p-3 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            'Sold out',
                            'Out of ingredient',
                            'Prep finished',
                            'Equipment issue',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setReasonInput(t(preset))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                reasonInput === t(preset)
                                  ? 'bg-red-700 border-red-700 text-white'
                                  : 'bg-white border-red-200 text-red-900 hover:bg-red-100'
                              }`}
                            >
                              {t(preset)}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <input
                            type="text"
                            value={reasonInput}
                            onChange={(e) => setReasonInput(e.target.value)}
                            placeholder={t(
                              'Reason (e.g. Out of ingredient)...',
                            )}
                            className="flex-1 min-w-[160px] min-h-[36px] px-3 py-1.5 text-xs bg-white border border-red-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-600"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setReasonTargetId(null);
                                setReasonInput('Sold out');
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700"
                            >
                              {t('Cancel')}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy(item.id)}
                              onClick={() => {
                                const trimmed =
                                  reasonInput.trim() || 'Sold out';
                                void run(item.id, 'soldout', async () => {
                                  await onToggleMenuAvailability(
                                    item.id,
                                    false,
                                    trimmed,
                                  );
                                  setReasonTargetId(null);
                                  setReasonInput('Sold out');
                                });
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              {isBusy(item.id, 'soldout') && (
                                <Spinner className="w-3.5 h-3.5" />
                              )}
                              <span>{t('Confirm Sold Out')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
