'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ChefHat,
  Clock,
  LayoutGrid,
  Map as MapIcon,
  Move,
  Receipt,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { Spinner, useBusy } from '../lib/useBusy';
import {
  DiningTable,
  DiningZone,
  KitchenTicket,
  LiveOrderSummary,
  WaiterStaff,
} from '../types/pos';
import { isPlaced } from '../lib/floorMap';
import { ArrangeModal, FloorMap, type TablePlacement } from './FloorMap';
import { Button, Choice } from './ui/kit';
import { OrderSwitcher } from './OrderSwitcher';

interface FloorPlanViewProps {
  tables: DiningTable[];
  tickets: KitchenTicket[];
  orders: LiveOrderSummary[];
  staff: WaiterStaff[];
  selectedTableId: string;
  activeWaiter: WaiterStaff;
  isLiveMode: boolean;
  canOperateTables: boolean;
  canCreateOrders: boolean;
  canEditOrders: boolean;
  canServeOrders: boolean;
  canCreatePayments: boolean;
  onSelectTable: (tableId: string) => void;
  onSelectOrder: (tableId: string, orderId: string) => void;
  onSeatTable: (tableId: string, guestCount: number) => Promise<void> | void;
  onOpenOrderEntry: (tableId: string) => void;
  onServeReady: (tableId: string) => Promise<void> | void;
  onPayOrder: (orderId: string, tableLabel: string) => void;
  onRequestBill: (tableId: string) => Promise<void> | void;
  onCloseTable: (tableId: string) => Promise<void> | void;
  onStartTakeaway?: () => void;
  onOpenTakeawayOrder?: (orderId: string) => void;
  onServeOrder?: (orderId: string) => Promise<void> | void;
  /** Only for people who may change the room plan. */
  onArrange?: (places: TablePlacement[]) => Promise<void>;
}

const LOOK_KEY = 'rms.floorLook';
type FloorLook = 'map' | 'list';

/** A phone starts with the list, where every table fits the width. */
function firstLook(): FloorLook {
  if (typeof window === 'undefined') return 'map';
  try {
    const saved = window.localStorage.getItem(LOOK_KEY);
    if (saved === 'map' || saved === 'list') return saved;
  } catch {
    // ignore storage errors
  }
  return window.innerWidth >= 768 ? 'map' : 'list';
}

function Labelled({ Icon, text }: { Icon: LucideIcon; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="w-4 h-4" /> {text}
    </span>
  );
}

function findTableOrder(
  table: DiningTable,
  orders: LiveOrderSummary[],
): LiveOrderSummary | undefined {
  return (
    (table.openOrderId
      ? orders.find((o) => o.id === table.openOrderId)
      : undefined) ??
    orders.find((o) => o.tableId === table.id && o.paymentStatus !== 'Paid') ??
    orders.find((o) => o.tableId === table.id)
  );
}

/** What the table's card shows: with separate bills, everything still unpaid together. */
function tableTotal(table: DiningTable, orders: LiveOrderSummary[]): number {
  const all = orders.filter((o) => o.tableId === table.id);
  const unpaid = all.filter((o) => o.paymentStatus !== 'Paid');
  if (all.length === 0) return table.openOrderTotal ?? 0;
  return (unpaid.length > 0 ? unpaid : all).reduce(
    (sum, o) => sum + o.totals.grandTotal,
    0,
  );
}

function isTableUnpaid(
  table: DiningTable,
  order: LiveOrderSummary | undefined,
  tickets: KitchenTicket[],
  isLiveMode: boolean,
): boolean {
  if (isLiveMode) {
    if (order) {
      const hasLiveItems = order.items.some(
        (i) => i.itemStatus !== 'Cancelled',
      );
      const hasBalance =
        order.totals.balance > 0 || order.totals.grandTotal > 0;
      return order.paymentStatus !== 'Paid' && (hasLiveItems || hasBalance);
    }
    return (table.openOrderTotal ?? 0) > 0;
  }
  return (
    tickets.some(
      (tk) => tk.tableId === table.id && tk.status !== 'completed',
    ) ||
    table.draftItems.length > 0 ||
    (table.openOrderTotal ?? 0) > 0
  );
}

type TableStage =
  | 'out_of_service'
  | 'completed'
  | 'bill_requested'
  | 'ready'
  | 'preparing'
  | 'queued'
  | 'served'
  | 'unpaid_check'
  | 'seated'
  | 'reserved'
  | 'open';

function deriveTableStage(
  table: DiningTable,
  order: LiveOrderSummary | undefined,
  tickets: KitchenTicket[],
  isLiveMode: boolean,
  isUnpaid: boolean,
): TableStage {
  if (table.isOutOfService) return 'out_of_service';
  const tableTickets = tickets.filter((tk) => tk.tableId === table.id);

  if (isLiveMode) {
    const activeItems =
      order?.items.filter((i) => i.itemStatus !== 'Cancelled') ?? [];
    const hasReady =
      activeItems.some((i) => i.itemStatus === 'Ready') ||
      tableTickets.some((tk) => tk.status === 'ready');
    const hasPreparing =
      activeItems.some((i) => i.itemStatus === 'InPreparation') ||
      tableTickets.some((tk) => tk.status === 'preparing') ||
      order?.kitchenStatus === 'InProgress';
    const hasQueued =
      activeItems.some(
        (i) => i.itemStatus === 'Sent' || i.itemStatus === 'Pending',
      ) ||
      tableTickets.some((tk) => tk.status === 'queued') ||
      order?.kitchenStatus === 'NotStarted' ||
      table.draftItems.length > 0;
    const hasServed =
      (activeItems.length > 0 &&
        activeItems.every(
          (i) => i.itemStatus === 'Served' || i.itemStatus === 'Collected',
        )) ||
      table.rawServiceState === 'Served' ||
      order?.kitchenStatus === 'Served';
    const isCompleted =
      (table.rawServiceState === 'Cleaning' && !isUnpaid) ||
      Boolean(
        order &&
        (order.orderStatus === 'Completed' || order.paymentStatus === 'Paid'),
      );

    if (isCompleted) return 'completed';
    if (
      table.status === 'bill_requested' ||
      table.rawServiceState === 'AwaitingPayment'
    ) {
      return 'bill_requested';
    }
    if (hasReady) return 'ready';
    if (hasPreparing) return 'preparing';
    if (hasQueued) return 'queued';
    if (hasServed) return 'served';
    if (isUnpaid) return 'unpaid_check';
    if (table.status === 'seated') return 'seated';
    if (table.rawServiceState === 'Reserved') return 'reserved';
    return 'open';
  }

  const hasReady = tableTickets.some((tk) => tk.status === 'ready');
  const hasPreparing = tableTickets.some((tk) => tk.status === 'preparing');
  const hasQueued =
    tableTickets.some((tk) => tk.status === 'queued') ||
    table.draftItems.length > 0;
  const hasServed =
    (tableTickets.length > 0 &&
      tableTickets.every((tk) => tk.status === 'served')) ||
    table.rawServiceState === 'Served';
  const isCompleted =
    (tableTickets.length > 0 &&
      tableTickets.every((tk) => tk.status === 'completed')) ||
    (table.rawServiceState === 'Cleaning' && !isUnpaid);

  if (isCompleted) return 'completed';
  if (table.status === 'bill_requested') return 'bill_requested';
  if (hasReady) return 'ready';
  if (hasPreparing) return 'preparing';
  if (hasQueued) return 'queued';
  if (hasServed) return 'served';
  if (isUnpaid) return 'unpaid_check';
  if (table.status === 'seated') return 'seated';
  if (table.rawServiceState === 'Reserved') return 'reserved';
  return 'open';
}

function getStatusMeta(stage: TableStage) {
  switch (stage) {
    case 'out_of_service':
      return {
        label: 'Out of Service',
        badgeClass: 'bg-zinc-200 text-zinc-700',
        stripeClass: 'bg-zinc-400',
        cardClass: 'border-zinc-300 border-dashed bg-zinc-100/80',
        dotClass: 'bg-zinc-500',
        pingClass: '',
        Icon: Wrench,
      };
    case 'queued':
      return {
        label: 'Queued',
        badgeClass: 'bg-orange-100 text-orange-900 border border-orange-200',
        stripeClass: 'bg-orange-500 animate-pulse',
        cardClass: 'border-orange-300 bg-orange-50',
        dotClass: 'bg-orange-500 animate-pulse',
        pingClass: '',
        Icon: Clock,
      };
    case 'preparing':
      return {
        label: 'Preparing',
        badgeClass: 'bg-amber-100 text-amber-900 border border-amber-200',
        stripeClass: 'pos-stripe-preparing',
        cardClass: 'border-amber-300 bg-amber-50',
        dotClass: 'bg-amber-500 animate-pulse',
        pingClass: '',
        Icon: ChefHat,
      };
    case 'ready':
      return {
        label: 'Ready',
        badgeClass: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
        stripeClass: 'bg-emerald-600',
        cardClass: 'border-emerald-400 bg-emerald-50 pos-card-ready',
        dotClass: 'bg-emerald-600',
        pingClass: 'bg-emerald-500',
        Icon: Bell,
      };
    case 'served':
      return {
        label: 'Served',
        badgeClass: 'bg-indigo-100 text-indigo-900 border border-indigo-200',
        stripeClass: 'bg-indigo-600',
        cardClass: 'border-indigo-300 bg-indigo-50',
        dotClass: 'bg-indigo-600',
        pingClass: '',
        Icon: UtensilsCrossed,
      };
    case 'completed':
      return {
        label: 'Completed',
        badgeClass: 'bg-teal-100 text-teal-900 border border-teal-200',
        stripeClass: 'bg-teal-600',
        cardClass: 'border-teal-300 bg-teal-50',
        dotClass: 'bg-teal-600',
        pingClass: '',
        Icon: CheckCircle2,
      };
    case 'bill_requested':
      return {
        label: 'Awaiting Payment',
        badgeClass: 'bg-red-100 text-red-900 border border-red-200',
        stripeClass: 'bg-red-600',
        cardClass: 'border-red-300 bg-red-50 pos-card-bill',
        dotClass: 'bg-red-600',
        pingClass: 'bg-red-500',
        Icon: Receipt,
      };
    case 'unpaid_check':
      return {
        label: 'Unpaid Check',
        badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200',
        stripeClass: 'bg-rose-500',
        cardClass: 'border-rose-300 bg-rose-50',
        dotClass: 'bg-rose-600 animate-pulse',
        pingClass: '',
        Icon: Receipt,
      };
    case 'seated':
      return {
        label: 'Seated',
        badgeClass: 'bg-sky-50 text-sky-800 border border-sky-200',
        stripeClass: 'bg-sky-600',
        cardClass: 'border-sky-300 bg-sky-50',
        dotClass: 'bg-sky-600',
        pingClass: '',
        Icon: Users,
      };
    case 'reserved':
      return {
        label: 'Reserved',
        badgeClass: 'bg-violet-50 text-violet-800 border border-violet-200',
        stripeClass: 'bg-violet-500',
        cardClass: 'border-violet-300 bg-violet-50',
        dotClass: 'bg-violet-500',
        pingClass: '',
        Icon: Clock,
      };
    case 'open':
    default:
      return {
        label: 'Available',
        badgeClass: 'bg-zinc-100 text-zinc-600',
        stripeClass: 'bg-zinc-300',
        cardClass: 'border-zinc-200 bg-white',
        dotClass: 'bg-zinc-300',
        pingClass: '',
        Icon: CheckCircle2,
      };
  }
}

export function FloorPlanView({
  tables,
  tickets,
  orders,
  staff,
  selectedTableId,
  activeWaiter,
  isLiveMode,
  canOperateTables,
  canCreateOrders,
  canEditOrders,
  canServeOrders,
  canCreatePayments,
  onSelectTable,
  onSelectOrder,
  onSeatTable,
  onOpenOrderEntry,
  onServeReady,
  onPayOrder,
  onRequestBill,
  onCloseTable,
  onStartTakeaway,
  onOpenTakeawayOrder,
  onServeOrder,
  onArrange,
}: FloorPlanViewProps) {
  const { t, tv } = useI18n();
  const { run, is: isBusy } = useBusy();
  const [zoneFilter, setZoneFilter] = useState<'All Zones' | DiningZone>(
    'All Zones',
  );
  const [onlyMySection, setOnlyMySection] = useState(false);
  const [seatDraftCount, setSeatDraftCount] = useState(2);
  const [look, setLook] = useState<FloorLook>(firstLook);
  const [arranging, setArranging] = useState<string | null>(null);
  // Phones and upright tablets show the chosen table in a sheet from below
  const [sheetOpen, setSheetOpen] = useState(false);

  const zones: ('All Zones' | DiningZone)[] = [
    'All Zones',
    ...Array.from(new Set(tables.map((tb) => tb.zone))),
  ];
  const effectiveZone = zones.includes(zoneFilter) ? zoneFilter : 'All Zones';

  const visibleTables = tables.filter((table) => {
    if (effectiveZone !== 'All Zones' && table.zone !== effectiveZone) {
      return false;
    }
    if (
      onlyMySection &&
      activeWaiter.section !== 'All Zones' &&
      table.zone !== activeWaiter.section
    ) {
      return false;
    }
    return true;
  });

  const selectedTable =
    tables.find((tb) => tb.id === selectedTableId) ?? tables[0];

  const openTablesCount = tables.filter(
    (tb) => tb.status === 'open' && !tb.isOutOfService,
  ).length;
  const activeCoversCount = tables.reduce((sum, tb) => sum + tb.guests, 0);
  const readyTablesCount = tables.filter((tb) => tb.status === 'ready').length;
  const openChecksSum = isLiveMode
    ? orders.reduce((sum, o) => sum + o.totals.grandTotal, 0)
    : tickets.reduce((sum, tk) => sum + tk.subtotal, 0);

  if (!selectedTable) {
    return (
      <main className="px-3 sm:px-4 py-10">
        <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center shadow-xs">
          <p className="text-base font-semibold text-zinc-900">
            {t('No tables returned from RMS-BMC')}
          </p>
          <p className="text-sm text-zinc-500 mt-1.5">
            {t(
              'Seed demo tables or configure dining areas in the Back Office.',
            )}
          </p>
        </div>
      </main>
    );
  }

  const selectedOrder = findTableOrder(selectedTable, orders);
  const tableTickets = tickets.filter((k) => k.tableId === selectedTable.id);
  const firedTotal = isLiveMode
    ? (selectedOrder?.totals.grandTotal ?? selectedTable.openOrderTotal ?? 0)
    : tableTickets.reduce((sum, tk) => sum + tk.subtotal, 0);
  const draftTotal = selectedTable.draftItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const assignedWaiter = staff.find(
    (w) => w.id === selectedTable.assignedWaiterId,
  );

  const selectedHasReadyItems = isLiveMode
    ? Boolean(selectedOrder?.items.some((i) => i.itemStatus === 'Ready'))
    : tableTickets.some((tk) => tk.status === 'ready');
  const hasUnpaidOrder = isTableUnpaid(
    selectedTable,
    selectedOrder,
    tickets,
    isLiveMode,
  );
  const selectedStage = deriveTableStage(
    selectedTable,
    selectedOrder,
    tickets,
    isLiveMode,
    hasUnpaidOrder,
  );
  const selectedMeta = getStatusMeta(selectedStage);

  /** What a table shows, on the map and in the list. */
  const describe = (table: DiningTable) => {
    const tableOrder = findTableOrder(table, orders);
    const tableUnpaid =
      !table.isOutOfService &&
      (isTableUnpaid(table, tableOrder, tickets, isLiveMode) ||
        orders.some(
          (o) =>
            o.tableId === table.id &&
            isTableUnpaid(table, o, tickets, isLiveMode),
        ));
    const tableStage = deriveTableStage(
      table,
      tableOrder,
      tickets,
      isLiveMode,
      tableUnpaid,
    );
    const meta = getStatusMeta(tableStage);
    const tableSum = isLiveMode
      ? tableTotal(table, orders)
      : tickets
          .filter((k) => k.tableId === table.id)
          .reduce((acc, k) => acc + k.subtotal, 0) +
        table.draftItems.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
    const waiter = staff.find((w) => w.id === table.assignedWaiterId);
    return { stage: tableStage, meta, tableUnpaid, tableSum, waiter };
  };
  const choose = (table: DiningTable) => {
    onSelectTable(table.id);
    setSeatDraftCount(Math.min(2, table.capacity));
    setSheetOpen(true);
  };

  /** A table on the map: small, so the stage is a colour and an icon. */
  const mapTable = (table: DiningTable, style: CSSProperties) => {
    const { meta, tableUnpaid, tableSum } = describe(table);
    return (
      <button
        key={table.id}
        type="button"
        onClick={() => choose(table)}
        aria-pressed={table.id === selectedTable.id}
        title={t(meta.label)}
        style={style}
        className={`absolute border-2 rounded-2xl p-1 flex flex-col items-center justify-center gap-0.5 text-center shadow-2xs hover:shadow-xs transition-shadow ${
          meta.cardClass
        } ${table.id === selectedTable.id ? 'ring-3 ring-brand-800' : ''}`}
      >
        <span className="flex items-center gap-1.5">
          <span className="text-xl font-bold leading-none text-zinc-950">
            {table.number}
          </span>
          <span
            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${meta.badgeClass}`}
          >
            <meta.Icon className="w-3 h-3" />
            <span className="sr-only">{t(meta.label)}</span>
          </span>
        </span>
        <span className="text-[11px] leading-tight text-zinc-700 tabular-nums whitespace-nowrap">
          {table.guests > 0
            ? `${table.guests}/${table.capacity}${table.seatedAt ? ` · ${table.seatedAt}` : ''}`
            : t('{count} seats', { count: table.capacity })}
        </span>
        {tableSum > 0 && (
          <span
            className={`font-mono text-sm leading-tight font-bold tabular-nums ${
              tableUnpaid ? 'text-rose-700' : 'text-zinc-950'
            }`}
          >
            {tableUnpaid && <span className="sr-only">{t('Unpaid')} </span>}$
            {tableSum.toFixed(2)}
          </span>
        )}
      </button>
    );
  };

  const summary: { label: string; value: ReactNode; Icon: LucideIcon }[] = [
    { label: 'Active Covers', value: activeCoversCount, Icon: Users },
    {
      label: 'Available Tables',
      value: `${openTablesCount} / ${tables.length}`,
      Icon: CheckCircle2,
    },
    { label: 'Ready at Pass', value: readyTablesCount, Icon: Bell },
    {
      label: 'Open Checks',
      value: `$${openChecksSum.toFixed(2)}`,
      Icon: Receipt,
    },
  ];
  const visibleZones = zones
    .slice(1)
    .filter((zone) => visibleTables.some((tb) => tb.zone === zone));
  const visibleStages = new Map(
    visibleTables.map((tb) => {
      const { stage, meta } = describe(tb);
      return [stage, meta] as const;
    }),
  );

  const panel = (
    <>
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <p className="text-xs font-medium text-zinc-500">
            {selectedTable.zone} ·{' '}
            {t('Max {count} guests', { count: selectedTable.capacity })}
          </p>
          <h2 className="text-2xl font-bold text-zinc-950 mt-0.5 tabular-nums">
            {t('Table {num}', { num: selectedTable.number })}
          </h2>
        </div>
        <span
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${selectedMeta.badgeClass}`}
        >
          {t(selectedMeta.label)}
        </span>
      </div>

      {selectedTable.isOutOfService ? (
        <div className="py-6 space-y-3">
          <p className="text-sm text-zinc-600">
            {t('Marked out of service:')}{' '}
            <strong className="text-zinc-900">
              {selectedTable.outOfServiceReason || t('Unavailable')}
            </strong>
            .
          </p>
        </div>
      ) : selectedTable.rawServiceState === 'Cleaning' ? (
        <div className="py-6 space-y-4">
          <p className="text-sm text-zinc-600 leading-relaxed">
            {t(
              'Table is being cleaned. Mark cleaning done once ready for new guests.',
            )}
          </p>
          {hasUnpaidOrder && (
            <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {t('Payment required before closing table.')}
            </p>
          )}
          {canCreatePayments && selectedOrder && hasUnpaidOrder && (
            <button
              type="button"
              onClick={() =>
                onPayOrder(
                  selectedOrder.id,
                  `${selectedTable.number} · #${selectedOrder.orderNo}`,
                )
              }
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
            >
              <Receipt className="w-4 h-4" />
              <span>{t('Take Payment')}</span>
            </button>
          )}
          {canOperateTables ? (
            <button
              type="button"
              disabled={hasUnpaidOrder || isBusy(selectedTable.id)}
              title={
                hasUnpaidOrder
                  ? t('Take payment before closing table')
                  : undefined
              }
              aria-busy={isBusy(selectedTable.id, 'close')}
              onClick={() =>
                void run(selectedTable.id, 'close', () =>
                  onCloseTable(selectedTable.id),
                )
              }
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 disabled:opacity-45 disabled:hover:bg-brand-900 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
            >
              {isBusy(selectedTable.id, 'close') ? (
                <Spinner />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {isBusy(selectedTable.id, 'close')
                  ? t('Saving...')
                  : t('Cleaning Done')}
              </span>
            </button>
          ) : (
            <p className="text-xs font-medium text-zinc-500">
              {t('Read-only view for your role.')}
            </p>
          )}
        </div>
      ) : selectedTable.status === 'open' && !hasUnpaidOrder ? (
        <div className="py-6 space-y-5">
          <p className="text-sm text-zinc-600 leading-relaxed">
            {t(
              'Table is ready for guests. Choose party size to seat and open its dining order.',
            )}
          </p>

          {canOperateTables && canCreateOrders ? (
            <>
              <div>
                <p className="text-xs font-semibold text-zinc-600 mb-2.5">
                  {t('Party Size')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {Array.from(
                    { length: selectedTable.capacity },
                    (_, i) => i + 1,
                  ).map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setSeatDraftCount(count)}
                      className={`min-w-[44px] min-h-[44px] rounded-xl border font-mono text-sm font-semibold tabular-nums transition-all ${
                        seatDraftCount === count
                          ? 'border-brand-900 bg-brand-900 text-white shadow-xs'
                          : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  void Promise.resolve(
                    onSeatTable(selectedTable.id, seatDraftCount),
                  ).then(() => onOpenOrderEntry(selectedTable.id));
                }}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
              >
                <span>
                  {t('Seat {count} Guests & Start Order', {
                    count: seatDraftCount,
                  })}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <p className="text-xs font-medium text-zinc-500">
              {t('Read-only view for your role.')}
            </p>
          )}
        </div>
      ) : (
        <div className="py-5 space-y-5">
          <dl className="grid grid-cols-2 gap-4 text-sm bg-zinc-50 rounded-xl p-3.5 border border-zinc-200/70">
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">
                {t('Assigned Staff')}
              </dt>
              <dd className="font-semibold text-zinc-900 mt-0.5 truncate">
                {assignedWaiter?.name ??
                (!selectedTable.assignedWaiterId ||
                selectedTable.assignedWaiterId === activeWaiter.id
                  ? activeWaiter.name
                  : t('Assigned'))}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-zinc-500">
                {t('Party & Seated')}
              </dt>
              <dd className="font-semibold text-zinc-900 mt-0.5 tabular-nums flex items-center gap-1.5">
                <span>
                  {t('{count} guests', { count: selectedTable.guests })}
                </span>
                {selectedTable.seatedAt && (
                  <>
                    <span aria-hidden="true">·</span>
                    <Clock className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{selectedTable.seatedAt}</span>
                  </>
                )}
              </dd>
            </div>
          </dl>

          {isLiveMode && (
            <OrderSwitcher
              orders={orders.filter((o) => o.tableId === selectedTable.id)}
              currentId={selectedOrder?.id}
              currencySymbol="$"
              onSelect={(id) => onSelectOrder(selectedTable.id, id)}
            />
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span className="font-medium">{t('Active Check')}</span>
              <span className="font-mono tabular-nums">
                {isLiveMode && selectedOrder
                  ? t('Order #{no}', { no: selectedOrder.orderNo })
                  : tableTickets.length === 1
                    ? t('{count} fired ticket', { count: 1 })
                    : t('{count} fired tickets', {
                        count: tableTickets.length,
                      })}
              </span>
            </div>

            {(!isLiveMode &&
              tableTickets.length === 0 &&
              selectedTable.draftItems.length === 0) ||
            (isLiveMode &&
              (!selectedOrder || selectedOrder.items.length === 0) &&
              selectedTable.draftItems.length === 0) ? (
              <p className="text-sm text-zinc-500 py-4 text-center bg-zinc-50/70 rounded-xl border border-dashed border-zinc-200">
                {t('Guests seated — no items ordered yet.')}
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 max-h-56 overflow-y-auto pr-1">
                {isLiveMode && selectedOrder
                  ? selectedOrder.items.map((item) => (
                      <div
                        key={item.lineId}
                        className="py-2 flex items-baseline justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="text-zinc-900 font-medium truncate">
                            <span className="text-xs text-zinc-500 mr-1.5 tabular-nums">
                              {item.quantity}x
                            </span>
                            {item.name}
                          </p>
                          <p className="text-xs text-zinc-500">
                            {t('Seat {seat}', { seat: item.seatNumber })} ·{' '}
                            {tv(item.itemStatus ?? 'Sent')}
                            {!item.stationCode
                              ? ` · ${t('Direct / No Kitchen')}`
                              : ''}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-zinc-800 tabular-nums shrink-0">
                          ${(item.unitPrice * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))
                  : tableTickets.flatMap((tk) =>
                      tk.items.map((item) => (
                        <div
                          key={`${tk.id}-${item.lineId}`}
                          className="py-2 flex items-baseline justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="text-zinc-900 font-medium truncate">
                              <span className="text-xs text-zinc-500 mr-1.5 tabular-nums">
                                {item.quantity}x
                              </span>
                              {item.name}
                            </p>
                            <p className="text-xs text-zinc-500">
                              {tk.ticketNumber} ·{' '}
                              {t('Seat {seat}', { seat: item.seatNumber })} ·{' '}
                              {tv(tk.status)}
                            </p>
                          </div>
                          <span className="text-xs font-medium text-zinc-800 tabular-nums shrink-0">
                            ${(item.unitPrice * item.quantity).toFixed(2)}
                          </span>
                        </div>
                      )),
                    )}
                {selectedTable.draftItems.map((item) => (
                  <div
                    key={item.lineId}
                    className="py-2 flex items-baseline justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="text-amber-900 font-medium truncate">
                        <span className="text-xs mr-1.5 tabular-nums">
                          {item.quantity}x
                        </span>
                        {item.name}
                      </p>
                      <p className="text-xs text-amber-700">
                        {t('Unsent draft · Seat {seat}', {
                          seat: item.seatNumber,
                        })}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-amber-900 tabular-nums shrink-0">
                      ${(item.unitPrice * item.quantity).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-zinc-200 flex items-baseline justify-between">
              <span className="text-sm font-medium text-zinc-700">
                {isLiveMode ? t('Order Total') : t('Table Subtotal')}
              </span>
              <span className="text-lg font-bold text-zinc-950 tabular-nums">
                ${(firedTotal + draftTotal).toFixed(2)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {canCreatePayments && selectedOrder && hasUnpaidOrder && (
              <button
                type="button"
                onClick={() =>
                  onPayOrder(
                    selectedOrder.id,
                    `${selectedTable.number} · #${selectedOrder.orderNo}`,
                  )
                }
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-brand-900 hover:bg-brand-800 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
              >
                <Receipt className="w-4 h-4" />
                <span>{t('Take Payment')}</span>
              </button>
            )}

            {canServeOrders && selectedHasReadyItems && (
              <button
                type="button"
                disabled={isBusy(selectedTable.id)}
                aria-busy={isBusy(selectedTable.id, 'serve')}
                onClick={() =>
                  void run(selectedTable.id, 'serve', () =>
                    onServeReady(selectedTable.id),
                  )
                }
                className={`w-full min-h-[48px] px-4 py-3 rounded-xl active:scale-[0.99] text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs ${
                  canCreatePayments && selectedOrder && hasUnpaidOrder
                    ? 'border border-brand-800 bg-white hover:bg-brand-50 text-brand-900'
                    : 'bg-brand-900 hover:bg-brand-800 text-white'
                }`}
              >
                {isBusy(selectedTable.id, 'serve') ? (
                  <Spinner />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {isBusy(selectedTable.id, 'serve')
                    ? t('Saving...')
                    : t('Mark Served')}
                </span>
              </button>
            )}

            {(canCreateOrders || canEditOrders) && (
              <button
                type="button"
                onClick={() => onOpenOrderEntry(selectedTable.id)}
                className={`w-full min-h-[48px] px-4 py-3 rounded-xl active:scale-[0.99] text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs ${
                  (canServeOrders && selectedHasReadyItems) ||
                  (canCreatePayments && selectedOrder && hasUnpaidOrder)
                    ? 'border border-brand-800 bg-white hover:bg-brand-50 text-brand-900'
                    : 'bg-brand-900 hover:bg-brand-800 text-white'
                }`}
              >
                <span>
                  {selectedTable.draftItems.length > 0
                    ? t('Continue Draft ({count})', {
                        count: selectedTable.draftItems.length,
                      })
                    : t('Add Food & Drinks')}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {canOperateTables && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-busy={isBusy(selectedTable.id, 'bill')}
                    onClick={() =>
                      void run(selectedTable.id, 'bill', () =>
                        onRequestBill(selectedTable.id),
                      )
                    }
                    disabled={
                      selectedTable.status === 'bill_requested' ||
                      isBusy(selectedTable.id)
                    }
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-50 text-xs font-semibold text-zinc-800 transition-colors"
                  >
                    {isBusy(selectedTable.id, 'bill') && (
                      <Spinner className="w-3.5 h-3.5 inline mr-1.5 align-[-2px]" />
                    )}
                    {selectedTable.status === 'bill_requested'
                      ? t('Awaiting Payment')
                      : t('Request Bill')}
                  </button>
                  <button
                    type="button"
                    disabled={hasUnpaidOrder || isBusy(selectedTable.id)}
                    title={
                      hasUnpaidOrder
                        ? t('Take payment before closing table')
                        : undefined
                    }
                    aria-busy={isBusy(selectedTable.id, 'close')}
                    onClick={() =>
                      void run(selectedTable.id, 'close', () =>
                        onCloseTable(selectedTable.id),
                      )
                    }
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-800 disabled:opacity-45 disabled:hover:bg-white disabled:hover:border-zinc-200 disabled:hover:text-zinc-800 text-xs font-semibold text-zinc-800 transition-colors"
                  >
                    {isBusy(selectedTable.id, 'close') && (
                      <Spinner className="w-3.5 h-3.5 inline mr-1.5 align-[-2px]" />
                    )}
                    {t('Clear & Close')}
                  </button>
                </div>
                {hasUnpaidOrder && (
                  <p className="text-[11px] font-medium text-rose-700 text-center">
                    {t('Payment required before closing table.')}
                  </p>
                )}
              </div>
            )}

            {!canOperateTables &&
              !canCreateOrders &&
              !canEditOrders &&
              !canCreatePayments && (
                <p className="text-xs font-medium text-zinc-500 text-center py-2">
                  {t('Read-only view for your role.')}
                </p>
              )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <main className="px-3 sm:px-4 py-3 space-y-3">
      <section
        aria-label={t('Summary')}
        className="flex items-center gap-x-5 overflow-x-auto no-scrollbar text-sm whitespace-nowrap"
      >
        {summary.map(({ label, value, Icon }) => (
          <span
            key={label}
            className="inline-flex items-center gap-1.5 text-zinc-600"
          >
            <Icon className="w-4 h-4 text-brand-700" /> {t(label)}{' '}
            <strong className="text-base text-zinc-950 tabular-nums">
              {value}
            </strong>
          </span>
        ))}
      </section>

      <div className="lg:flex gap-4 items-start">
        <div className="space-y-6 min-w-0 flex-1">
          <section aria-label={t('Tables')} className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              {zones.length > 2 ? (
                <Choice<string>
                  label={t('Area')}
                  value={effectiveZone}
                  onChange={(zone) => setZoneFilter(zone as typeof zoneFilter)}
                  options={zones.map((zone) => ({
                    value: zone,
                    label: zone === 'All Zones' ? t('All Zones') : zone,
                  }))}
                />
              ) : (
                <h1 className="text-base font-bold">{t('Tables')}</h1>
              )}
              <div className="flex items-center gap-2 flex-wrap">
                {activeWaiter.section !== 'All Zones' && (
                  <button
                    type="button"
                    aria-pressed={onlyMySection}
                    onClick={() => setOnlyMySection((prev) => !prev)}
                    className={`min-h-[42px] px-3.5 py-2 text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                      onlyMySection
                        ? 'border-brand-800 bg-brand-900 text-white'
                        : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50'
                    }`}
                  >
                    {t('My Section')} ({activeWaiter.section})
                  </button>
                )}
                <Choice<FloorLook>
                  label={t('Show tables as')}
                  value={look}
                  onChange={(next) => {
                    setLook(next);
                    try {
                      window.localStorage.setItem(LOOK_KEY, next);
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  options={[
                    {
                      value: 'map',
                      label: <Labelled Icon={MapIcon} text={t('Map')} />,
                    },
                    {
                      value: 'list',
                      label: <Labelled Icon={LayoutGrid} text={t('List')} />,
                    },
                  ]}
                />
                {canCreateOrders && onStartTakeaway && (
                  <Button
                    onClick={onStartTakeaway}
                    className="!min-h-[42px] whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {t('New Takeaway')}
                  </Button>
                )}
              </div>
            </div>

            {look === 'map' ? (
              <>
                {visibleZones.map((zone) => {
                  const inZone = visibleTables.filter((tb) => tb.zone === zone);
                  return (
                    <div key={zone} className="space-y-2">
                      <div className="min-h-[42px] flex items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold">{zone}</h2>
                          {onArrange && !inZone.some(isPlaced) && (
                            <p className="text-xs text-zinc-600">
                              {t(
                                'The tables stand in rows until you arrange them like the real room.',
                              )}
                            </p>
                          )}
                        </div>
                        {onArrange && (
                          <Button
                            tone="plain"
                            className="!min-h-[42px] shrink-0"
                            onClick={() => setArranging(zone)}
                          >
                            <Move className="w-4 h-4" /> {t('Arrange')}
                          </Button>
                        )}
                      </div>
                      <FloorMap tables={inZone}>{mapTable}</FloorMap>
                    </div>
                  );
                })}
                <div aria-hidden="true" className="flex gap-1.5 flex-wrap">
                  {[...visibleStages].map(([stage, meta]) => (
                    <span
                      key={stage}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                    >
                      <meta.Icon className="w-3.5 h-3.5" /> {t(meta.label)}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(155px,1fr))] gap-3">
                {visibleTables.map((table) => {
                  const { meta, tableUnpaid, tableSum, waiter } =
                    describe(table);
                  const StatusIcon = meta.Icon;
                  const isSelected = table.id === selectedTable.id;
                  return (
                    <button
                      key={table.id}
                      type="button"
                      onClick={() => choose(table)}
                      aria-pressed={isSelected}
                      className={`relative overflow-hidden text-left border rounded-2xl p-3.5 pt-5 min-h-[136px] flex flex-col justify-between gap-2 shadow-2xs transition-shadow hover:shadow-xs ${
                        meta.cardClass
                      } ${isSelected ? 'ring-2 ring-brand-800' : ''}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 left-0 right-0 h-2.5 ${meta.stripeClass}`}
                      />

                      <div className="flex items-start justify-between gap-2 pt-0.5">
                        <div>
                          <span className="text-3xl font-bold leading-none text-zinc-950 tabular-nums">
                            {table.number}
                          </span>
                          <p className="text-xs text-zinc-600 mt-1">
                            {table.zone}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {tableUnpaid && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-bold uppercase tracking-wide">
                              {t('Unpaid')}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-xs text-zinc-700 tabular-nums">
                            {table.guests}/{table.capacity}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold ${meta.badgeClass}`}
                        >
                          {meta.pingClass ? (
                            <span className="relative flex h-2 w-2 shrink-0">
                              <span
                                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${meta.pingClass}`}
                              />
                              <span
                                className={`relative inline-flex rounded-full h-2 w-2 ${meta.dotClass}`}
                              />
                            </span>
                          ) : (
                            <StatusIcon className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{t(meta.label)}</span>
                        </span>

                        <div className="flex items-center justify-between text-xs text-zinc-700 tabular-nums">
                          <span className="truncate">
                            {table.isOutOfService
                              ? (table.outOfServiceReason ?? t('Unavailable'))
                              : waiter
                                ? waiter.name.split(' ')[0]
                                : table.assignedWaiterId
                                  ? t('Assigned')
                                  : t('Open')}
                            {table.seatedAt ? ` · ${table.seatedAt}` : ''}
                          </span>
                          {tableSum > 0 && (
                            <span
                              className={`font-mono text-sm font-bold ${
                                tableUnpaid ? 'text-rose-700' : 'text-zinc-950'
                              }`}
                            >
                              ${tableSum.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {visibleTables.length === 0 && (
              <div className="col-span-full bg-white border border-zinc-200 rounded-2xl p-10 text-center">
                <p className="text-sm font-medium text-zinc-900">
                  {t('No tables match the current zone filter.')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setZoneFilter('All Zones');
                    setOnlyMySection(false);
                  }}
                  className="mt-4 min-h-[42px] px-4 py-2 text-xs font-medium text-white bg-brand-900 rounded-lg hover:bg-brand-800"
                >
                  {t('Show All Tables')}
                </button>
              </div>
            )}
          </section>

          {(() => {
            const takeawayOrders = orders.filter(
              (o) =>
                !o.tableId &&
                (o.orderType === 'Takeaway' || !o.tableCode) &&
                o.orderStatus !== 'Completed' &&
                !(o.paymentStatus === 'Paid' && o.kitchenStatus === 'Served'),
            );
            if (takeawayOrders.length === 0) return null;
            return (
              <div className="col-span-full pt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-brand-800" />
                    <span>{t('Active Takeaway Orders')}</span>
                    <span className="px-2 py-0.5 rounded-full bg-zinc-200 text-zinc-800 text-xs tabular-nums">
                      {takeawayOrders.length}
                    </span>
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {takeawayOrders.map((order) => {
                    const activeItems = order.items.filter(
                      (i) => i.itemStatus !== 'Cancelled',
                    );
                    const hasReady = activeItems.some(
                      (i) => i.itemStatus === 'Ready',
                    );
                    const hasPreparing =
                      activeItems.some(
                        (i) => i.itemStatus === 'InPreparation',
                      ) || order.kitchenStatus === 'InProgress';
                    const hasQueued =
                      activeItems.some(
                        (i) =>
                          i.itemStatus === 'Sent' || i.itemStatus === 'Pending',
                      ) || order.kitchenStatus === 'NotStarted';
                    const isUnpaid = order.paymentStatus !== 'Paid';
                    const stage: TableStage = hasReady
                      ? 'ready'
                      : hasPreparing
                        ? 'preparing'
                        : hasQueued
                          ? 'queued'
                          : isUnpaid
                            ? 'served'
                            : 'completed';
                    const meta = getStatusMeta(stage);
                    const label =
                      order.pickupName || order.customerName || 'Walk-in';
                    return (
                      <div
                        key={order.id}
                        className={`relative overflow-hidden rounded-2xl border p-4 space-y-3 shadow-2xs ${meta.cardClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute top-0 left-0 right-0 h-1.5 ${meta.stripeClass}`}
                        />
                        <div className="flex items-start justify-between gap-2 pt-0.5">
                          <div className="min-w-0">
                            <p className="font-mono text-base font-bold text-zinc-950 truncate">
                              #{order.orderNo} · {label}
                            </p>
                            <p className="text-xs text-zinc-600 truncate mt-0.5">
                              {activeItems
                                .slice(0, 3)
                                .map((i) => `${i.quantity}x ${i.name}`)
                                .join(', ')}
                              {activeItems.length > 3
                                ? ` +${activeItems.length - 3}`
                                : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                                isUnpaid
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-teal-600 text-white'
                              }`}
                            >
                              {isUnpaid ? t('Unpaid') : t('Paid')}
                            </span>
                            <p className="font-mono text-sm font-bold text-zinc-950 tabular-nums">
                              ${order.totals.grandTotal.toFixed(2)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/70">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {t(meta.label)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {(canCreateOrders || canEditOrders) &&
                              order.paymentStatus === 'Unpaid' &&
                              onOpenTakeawayOrder && (
                                <button
                                  type="button"
                                  onClick={() => onOpenTakeawayOrder(order.id)}
                                  className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-800"
                                >
                                  {t('Add Items')}
                                </button>
                              )}
                            {canServeOrders && hasReady && onServeOrder && (
                              <button
                                type="button"
                                disabled={isBusy(order.id)}
                                aria-busy={isBusy(order.id)}
                                onClick={() =>
                                  void run(order.id, 'serve', () =>
                                    onServeOrder(order.id),
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-brand-900 hover:bg-brand-800 disabled:opacity-70 disabled:cursor-wait text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                {isBusy(order.id) && (
                                  <Spinner className="w-3 h-3" />
                                )}
                                <span>
                                  {isBusy(order.id)
                                    ? t('Saving...')
                                    : t('Mark Served')}
                                </span>
                              </button>
                            )}
                            {canCreatePayments &&
                              order.paymentStatus === 'Unpaid' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPayOrder(
                                      order.id,
                                      `${t('Takeaway')} · #${order.orderNo} (${label})`,
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                                >
                                  {t('Take Payment')}
                                </button>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>

        <aside
          aria-label={t('Selected table')}
          className="hidden lg:block w-[360px] shrink-0 sticky top-[var(--bar)] bg-white border border-zinc-200 rounded-2xl shadow-xs p-5 max-h-[calc(100dvh-var(--bar)-12px)] overflow-y-auto"
        >
          {panel}
        </aside>
      </div>

      {arranging && onArrange && tables.some((tb) => tb.zone === arranging) && (
        <ArrangeModal
          area={arranging}
          tables={tables.filter((tb) => tb.zone === arranging)}
          onSave={onArrange}
          onClose={() => setArranging(null)}
        />
      )}

      {sheetOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex items-end bg-zinc-950/40"
          onClick={(e) => e.target === e.currentTarget && setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-label={t('Table {num}', { num: selectedTable.number })}
            className="pos-sheet relative w-full max-h-[85dvh] overflow-y-auto bg-white rounded-t-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex justify-end -mt-2 mb-1">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label={t('Close')}
                className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {panel}
          </div>
        </div>
      )}
    </main>
  );
}
