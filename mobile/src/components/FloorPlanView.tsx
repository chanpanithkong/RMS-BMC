'use client';

import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ChefHat,
  Clock,
  Receipt,
  Users,
  Wrench,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  DiningTable,
  DiningZone,
  KitchenTicket,
  LiveOrderSummary,
  TableStatus,
  WaiterStaff,
} from '../types/pos';

interface FloorPlanViewProps {
  tables: DiningTable[];
  tickets: KitchenTicket[];
  orders: LiveOrderSummary[];
  staff: WaiterStaff[];
  selectedTableId: string;
  activeWaiter: WaiterStaff;
  isLiveMode: boolean;
  onSelectTable: (tableId: string) => void;
  onSeatTable: (tableId: string, guestCount: number) => Promise<void> | void;
  onOpenOrderEntry: (tableId: string) => void;
  onRequestBill: (tableId: string) => Promise<void> | void;
  onCloseTable: (tableId: string) => Promise<void> | void;
}

function getStatusMeta(
  status: TableStatus,
  rawServiceState?: string,
  isOutOfService?: boolean,
) {
  if (isOutOfService) {
    return {
      label: 'Out of Service',
      badgeClass: 'bg-zinc-200 text-zinc-700',
      stripeClass: 'bg-zinc-400',
      cardClass: 'border-zinc-300 border-dashed bg-zinc-100/80',
      Icon: Wrench,
    };
  }
  switch (status) {
    case 'open':
      return {
        label:
          rawServiceState === 'Cleaning'
            ? 'Cleaning'
            : rawServiceState === 'Reserved'
              ? 'Reserved'
              : 'Available',
        badgeClass: 'bg-zinc-100 text-zinc-600',
        stripeClass: 'bg-zinc-300',
        cardClass: 'border-zinc-200/90 bg-white',
        Icon: CheckCircle2,
      };
    case 'seated':
      return {
        label: 'Seated',
        badgeClass: 'bg-sky-50 text-sky-800 border border-sky-200',
        stripeClass: 'bg-sky-600',
        cardClass: 'border-sky-200 bg-white',
        Icon: Users,
      };
    case 'ordered':
      return {
        label: 'Preparing',
        badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
        stripeClass: 'bg-amber-500',
        cardClass: 'border-amber-200 bg-amber-50/20',
        Icon: ChefHat,
      };
    case 'ready':
      return {
        label: rawServiceState === 'Served' ? 'Served' : 'Ready to Serve',
        badgeClass: 'bg-emerald-50 text-emerald-900 border border-emerald-200',
        stripeClass: 'bg-emerald-700',
        cardClass: 'border-emerald-600/70 bg-emerald-50/30',
        Icon: Bell,
      };
    case 'bill_requested':
      return {
        label: 'Awaiting Payment',
        badgeClass: 'bg-red-50 text-red-800 border border-red-200',
        stripeClass: 'bg-red-600',
        cardClass: 'border-red-200 bg-red-50/20',
        Icon: Receipt,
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
  onSelectTable,
  onSeatTable,
  onOpenOrderEntry,
  onRequestBill,
  onCloseTable,
}: FloorPlanViewProps) {
  const { t, tv } = useI18n();
  const [zoneFilter, setZoneFilter] = useState<'All Zones' | DiningZone>(
    'All Zones',
  );
  const [onlyMySection, setOnlyMySection] = useState(false);
  const [seatDraftCount, setSeatDraftCount] = useState(2);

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
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center shadow-xs">
          <p className="text-base font-semibold text-zinc-900">
            {t('No tables returned from RMS-BMC')}
          </p>
          <p className="text-sm text-zinc-500 mt-1.5">
            {t('Seed demo tables or configure dining areas in the Back Office (:3000).')}
          </p>
        </div>
      </main>
    );
  }

  const selectedOrder = selectedTable.openOrderId
    ? orders.find((o) => o.id === selectedTable.openOrderId)
    : orders.find((o) => o.tableId === selectedTable.id);
  const tableTickets = tickets.filter((k) => k.tableId === selectedTable.id);
  const firedTotal = isLiveMode
    ? selectedOrder?.totals.grandTotal ?? selectedTable.openOrderTotal ?? 0
    : tableTickets.reduce((sum, tk) => sum + tk.subtotal, 0);
  const draftTotal = selectedTable.draftItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const assignedWaiter = staff.find(
    (w) => w.id === selectedTable.assignedWaiterId,
  );

  const selectedMeta = getStatusMeta(
    selectedTable.status,
    selectedTable.rawServiceState,
    selectedTable.isOutOfService,
  );

  return (
    <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-zinc-200/80 rounded-xl px-4 py-3.5 shadow-2xs">
          <p className="text-xs font-medium text-zinc-500">{t('Active Covers')}</p>
          <p className="font-mono text-2xl font-bold text-zinc-950 mt-1 tabular-nums">
            {activeCoversCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200/80 rounded-xl px-4 py-3.5 shadow-2xs">
          <p className="text-xs font-medium text-zinc-500">{t('Available Tables')}</p>
          <p className="font-mono text-2xl font-bold text-zinc-950 mt-1 tabular-nums">
            {openTablesCount}{' '}
            <span className="text-xs font-normal text-zinc-400">
              / {tables.length}
            </span>
          </p>
        </div>
        <div className="bg-white border border-zinc-200/80 rounded-xl px-4 py-3.5 shadow-2xs">
          <p className="text-xs font-medium text-zinc-500">{t('Ready at Pass')}</p>
          <p className="font-mono text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
            {readyTablesCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200/80 rounded-xl px-4 py-3.5 shadow-2xs">
          <p className="text-xs font-medium text-zinc-500">{t('Open Checks')}</p>
          <p className="font-mono text-2xl font-bold text-zinc-950 mt-1 tabular-nums">
            ${openChecksSum.toFixed(2)}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-zinc-950">
          {t('Dining Room Floor Plan')}
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Filter tables by dining zone"
            className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl overflow-x-auto"
          >
            {zones.map((zone) => {
              const active = effectiveZone === zone;
              return (
                <button
                  key={zone}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setZoneFilter(zone)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-950 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {zone === 'All Zones' ? t('All Zones') : zone}
                </button>
              );
            })}
          </div>

          {activeWaiter.section !== 'All Zones' && (
            <button
              type="button"
              onClick={() => setOnlyMySection((prev) => !prev)}
              className={`min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                onlyMySection
                  ? 'border-emerald-800 bg-emerald-900 text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
              }`}
            >
              {t('My Section')} ({activeWaiter.section})
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Restaurant tables"
          className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-4"
        >
          {visibleTables.map((table) => {
            const meta = getStatusMeta(
              table.status,
              table.rawServiceState,
              table.isOutOfService,
            );
            const StatusIcon = meta.Icon;
            const isSelected = table.id === selectedTable.id;
            const tableOrder = table.openOrderId
              ? orders.find((o) => o.id === table.openOrderId)
              : undefined;
            const tableSum = isLiveMode
              ? tableOrder?.totals.grandTotal ?? table.openOrderTotal ?? 0
              : tickets
                  .filter((k) => k.tableId === table.id)
                  .reduce((acc, k) => acc + k.subtotal, 0);
            const waiter = staff.find((w) => w.id === table.assignedWaiterId);

            return (
              <button
                key={table.id}
                type="button"
                onClick={() => {
                  onSelectTable(table.id);
                  setSeatDraftCount(Math.min(2, table.capacity));
                }}
                className={`relative overflow-hidden text-left p-5 rounded-2xl border transition-all min-h-[164px] flex flex-col justify-between shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 ${
                  meta.cardClass
                } ${
                  isSelected
                    ? 'ring-2 ring-zinc-950 border-zinc-950 shadow-sm'
                    : 'hover:border-zinc-400'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-0 right-0 h-1 ${meta.stripeClass}`}
                />

                <div className="flex items-start justify-between gap-2 pt-0.5">
                  <div>
                    <span className="font-mono text-2xl font-bold text-zinc-950 tabular-nums tracking-tight">
                      {table.number}
                    </span>
                    <p className="text-xs text-zinc-500 mt-0.5">{table.zone}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 font-mono text-xs text-zinc-700 tabular-nums">
                    {table.guests}/{table.capacity}
                  </span>
                </div>

                <div className="pt-4 mt-4 border-t border-zinc-200/70 space-y-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold ${meta.badgeClass}`}
                  >
                    <StatusIcon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t(meta.label)}</span>
                  </span>

                  <div className="flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                    <span className="truncate">
                      {table.isOutOfService
                        ? table.outOfServiceReason ?? t('Unavailable')
                        : waiter
                          ? waiter.name.split(' ')[0]
                          : table.assignedWaiterId
                            ? t('Assigned')
                            : t('Open')}
                      {table.seatedAt ? ` · ${table.seatedAt}` : ''}
                    </span>
                    {tableSum > 0 && (
                      <span className="font-mono font-semibold text-zinc-950">
                        ${tableSum.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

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
                className="mt-4 min-h-[42px] px-4 py-2 text-xs font-medium text-white bg-zinc-900 rounded-lg hover:bg-zinc-800"
              >
                {t('Show All Tables')}
              </button>
            </div>
          )}
        </section>

        <aside
          aria-label="Selected table inspector"
          className="lg:col-span-4 bg-white border border-zinc-200/90 rounded-2xl p-6 shadow-xs sticky top-22"
        >
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200">
            <div>
              <p className="text-xs font-medium text-zinc-500">
                {selectedTable.zone} ·{' '}
                {t('Max {count} guests', { count: selectedTable.capacity })}
              </p>
              <h2 className="font-mono text-2xl font-bold text-zinc-950 mt-0.5 tabular-nums">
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
          ) : selectedTable.status === 'open' ? (
            <div className="py-6 space-y-5">
              <p className="text-sm text-zinc-600 leading-relaxed">
                {t(
                  'Table is ready for guests. Choose party size to seat and open its dining order.',
                )}
              </p>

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
                          ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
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
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
              >
                <span>
                  {t('Seat {count} Guests & Start Order', {
                    count: seatDraftCount,
                  })}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="py-5 space-y-5">
              <dl className="grid grid-cols-2 gap-4 text-sm bg-zinc-50 rounded-xl p-3.5 border border-zinc-200/70">
                <div>
                  <dt className="text-[11px] font-medium text-zinc-500">
                    {t('Assigned Staff')}
                  </dt>
                  <dd className="font-semibold text-zinc-900 mt-0.5 truncate">
                    {assignedWaiter?.name ?? activeWaiter.name}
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
                                <span className="font-mono text-xs text-zinc-500 mr-1.5 tabular-nums">
                                  {item.quantity}x
                                </span>
                                {item.name}
                              </p>
                              <p className="text-xs text-zinc-500">
                                {t('Seat {seat}', { seat: item.seatNumber })} ·{' '}
                                {tv(item.itemStatus ?? 'Sent')}
                              </p>
                            </div>
                            <span className="font-mono text-xs font-medium text-zinc-800 tabular-nums shrink-0">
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
                                  <span className="font-mono text-xs text-zinc-500 mr-1.5 tabular-nums">
                                    {item.quantity}x
                                  </span>
                                  {item.name}
                                </p>
                                <p className="text-xs text-zinc-500">
                                  {tk.ticketNumber} ·{' '}
                                  {t('Seat {seat}', { seat: item.seatNumber })}{' '}
                                  · {tv(tk.status)}
                                </p>
                              </div>
                              <span className="font-mono text-xs font-medium text-zinc-800 tabular-nums shrink-0">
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
                            <span className="font-mono text-xs mr-1.5 tabular-nums">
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
                        <span className="font-mono text-xs font-medium text-amber-900 tabular-nums shrink-0">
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
                  <span className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
                    ${(firedTotal + draftTotal).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenOrderEntry(selectedTable.id)}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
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

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void onRequestBill(selectedTable.id)}
                    disabled={selectedTable.status === 'bill_requested'}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-50 text-xs font-semibold text-zinc-800 transition-colors"
                  >
                    {selectedTable.status === 'bill_requested'
                      ? t('Awaiting Payment')
                      : t('Request Bill')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onCloseTable(selectedTable.id)}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-800 text-xs font-semibold text-zinc-800 transition-colors"
                  >
                    {t('Clear & Close')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
