'use client';

import { useState } from 'react';
import { Bell, CheckCircle2, ChefHat, Clock, Utensils } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { KitchenTicket, TicketStatus } from '../types/pos';

interface KitchenQueueViewProps {
  tickets: KitchenTicket[];
  canOperateKitchen: boolean;
  canServeOrders: boolean;
  onUpdateTicketStatus: (
    ticketId: string,
    nextStatus: TicketStatus,
  ) => Promise<void> | void;
}

const STATUS_FILTERS: ('all' | TicketStatus)[] = [
  'all',
  'queued',
  'preparing',
  'ready',
  'served',
];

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
        badgeClass: 'bg-zinc-100 text-zinc-500',
        borderClass: 'border-zinc-200',
        stripeClass: 'bg-zinc-300',
        Icon: CheckCircle2,
      };
  }
}

export function KitchenQueueView({
  tickets,
  canOperateKitchen,
  canServeOrders,
  onUpdateTicketStatus,
}: KitchenQueueViewProps) {
  const { t, tv } = useI18n();
  const [filter, setFilter] = useState<'all' | TicketStatus>('all');

  const filteredTickets = tickets.filter((ticket) => {
    if (filter === 'all') return true;
    return ticket.status === filter;
  });

  const readyCount = tickets.filter((tk) => tk.status === 'ready').length;
  const preparingCount = tickets.filter(
    (tk) => tk.status === 'preparing' || tk.status === 'queued',
  ).length;

  return (
    <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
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
                total: tickets.length,
              },
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter tickets by kitchen status"
          className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl overflow-x-auto"
        >
          {STATUS_FILTERS.map((status) => {
            const active = filter === status;
            const labelMap: Record<'all' | TicketStatus, string> = {
              all: 'All Tickets',
              queued: 'Queued',
              preparing: 'Preparing',
              ready: 'Ready',
              served: 'Served',
            };
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(status)}
                className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {t(labelMap[status])}
              </button>
            );
          })}
        </div>
      </div>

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

            return (
              <article
                key={ticket.id}
                className={`relative overflow-hidden bg-white border ${meta.borderClass} rounded-2xl shadow-2xs flex flex-col justify-between`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 left-0 right-0 h-1 ${meta.stripeClass}`}
                />

                <div>
                  <div className="px-5 py-4 border-b border-zinc-200 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
                          {ticket.tableNumber}
                        </span>
                        <span className="font-mono text-xs text-zinc-500 tabular-nums">
                          {ticket.ticketNumber}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
                        {ticket.waiterName} · {t('Fired')}{' '}
                        {ticket.firedAt || '—'} ·{' '}
                        <span
                          className={
                            ticket.elapsedMinutes >= 18
                              ? 'text-red-700 font-semibold'
                              : ticket.elapsedMinutes >= 10
                                ? 'text-amber-700 font-semibold'
                                : ''
                          }
                        >
                          {ticket.elapsedMinutes}m
                        </span>
                      </p>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${meta.badgeClass} shrink-0`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      <span>{t(meta.label)}</span>
                    </span>
                  </div>

                  <div className="px-5 py-4 divide-y divide-zinc-100">
                    {ticket.items.map((item) => (
                      <div key={item.lineId} className="py-2.5 first:pt-0">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-sm font-medium text-zinc-950">
                            <span className="font-mono text-xs text-zinc-500 mr-2 tabular-nums">
                              {item.quantity}x
                            </span>
                            {item.name}
                          </p>
                          <span className="font-mono text-[11px] text-zinc-500 tabular-nums shrink-0">
                            S{item.seatNumber} ·{' '}
                            {tv(item.itemStatus ?? item.course)}
                          </span>
                        </div>
                        {item.selectedModifiers.length > 0 && (
                          <p className="text-xs text-zinc-600 pl-6 mt-0.5">
                            {item.selectedModifiers
                              .map((m) => m.label)
                              .join(', ')}
                          </p>
                        )}
                        {item.notes && (
                          <p className="text-xs text-amber-800 pl-6 mt-0.5">
                            {t('Note:')} {item.notes}
                          </p>
                        )}
                        {item.holdCourse && (
                          <p className="text-xs text-amber-700 pl-6 mt-0.5 font-medium">
                            {t('Hold course')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="px-5 py-4 border-t border-zinc-200 bg-zinc-50/80 flex items-center justify-between gap-3">
                  <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums">
                    {ticket.subtotal > 0
                      ? `$${ticket.subtotal.toFixed(2)}`
                      : '—'}
                  </span>

                  <div className="flex items-center gap-2">
                    {ticket.status === 'queued' && canOperateKitchen && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTicketStatus(ticket.id, 'preparing')
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-100 text-xs font-semibold text-zinc-800 transition-colors"
                      >
                        {t('Start Preparing')}
                      </button>
                    )}
                    {ticket.status === 'preparing' && canOperateKitchen && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTicketStatus(ticket.id, 'ready')
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-emerald-800 bg-white hover:bg-emerald-50 text-xs font-semibold text-emerald-900 transition-colors"
                      >
                        {t('Mark Ready')}
                      </button>
                    )}
                    {(ticket.status === 'queued' ||
                      ticket.status === 'preparing') &&
                      !canOperateKitchen && (
                        <span className="text-xs text-zinc-500">
                          {t('Preparing in kitchen')}
                        </span>
                      )}
                    {ticket.status === 'ready' && canServeOrders && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTicketStatus(ticket.id, 'served')
                        }
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors shadow-xs"
                      >
                        {t('Confirm Served')}
                      </button>
                    )}
                    {ticket.status === 'served' && (
                      <span className="text-xs font-medium text-zinc-500">
                        {t('Delivered')}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
