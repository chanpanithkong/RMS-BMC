'use client';

import { useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { Spinner } from '../lib/useBusy';
import { DiningTable, LiveOrderSummary } from '../types/pos';

export type MoveRequest =
  | {
      kind: 'move';
      items: { lineId: string; quantity: number }[];
      to: { orderId?: string; tableId?: string };
    }
  | { kind: 'merge'; fromOrderId: string };

interface MoveItemsModalProps {
  order: LiveOrderSummary;
  orders: LiveOrderSummary[];
  tables: DiningTable[];
  /** Resolves to true when the server accepted it. */
  onSubmit: (request: MoveRequest) => Promise<boolean>;
  onClose: () => void;
}

/** Split an order, move items to another order or table, or merge another order into this one. */
export function MoveItemsModal({
  order,
  orders,
  tables,
  onSubmit,
  onClose,
}: MoveItemsModalProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'move' | 'merge'>('move');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [target, setTarget] = useState('new');
  const [from, setFrom] = useState('');
  const [saving, setSaving] = useState(false);

  const lines = order.items.filter(
    (i) => !i.parentLineId && i.itemStatus !== 'Cancelled',
  );
  const picked = lines.filter((l) => qty[l.lineId]);
  const everything =
    picked.length === lines.length &&
    picked.every((l) => qty[l.lineId] === l.quantity);
  const others = orders.filter(
    (o) =>
      o.id !== order.id &&
      o.orderType === order.orderType &&
      o.paymentStatus === 'Unpaid',
  );
  const label = (o: LiveOrderSummary) =>
    [o.tableCode ?? o.pickupName, `#${o.orderNo}`].filter(Boolean).join(' · ');
  const targets = [
    {
      id: 'new',
      label: order.tableId ? t('New order, same table') : t('New order'),
    },
    ...others.map((o) => ({ id: `order:${o.id}`, label: label(o) })),
    ...(order.orderType === 'DineIn'
      ? tables
          .filter((tb) => tb.status === 'open' && !tb.isOutOfService)
          .map((tb) => ({
            id: `table:${tb.id}`,
            label: t('Free table {table}', { table: tb.number }),
          }))
      : []),
  ];
  const mustLeaveOne = everything && !target.startsWith('order:');
  const ready =
    mode === 'merge' ? Boolean(from) : picked.length > 0 && !mustLeaveOne;

  const submit = async () => {
    setSaving(true);
    const [kind, id] = target.split(':');
    const ok = await onSubmit(
      mode === 'merge'
        ? { kind: 'merge', fromOrderId: from }
        : {
            kind: 'move',
            items: picked.map((l) => ({
              lineId: l.lineId,
              quantity: qty[l.lineId],
            })),
            to:
              kind === 'order'
                ? { orderId: id }
                : kind === 'table'
                  ? { tableId: id }
                  : {},
          },
    );
    setSaving(false);
    if (ok) onClose();
  };

  const choice = (active: boolean) =>
    `min-h-[48px] px-3.5 py-2.5 rounded-xl border text-sm font-medium text-left transition-colors ${
      active
        ? 'border-brand-900 bg-brand-50 text-brand-950'
        : 'border-zinc-200 bg-white hover:border-zinc-400 text-zinc-700'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-items-title"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-zinc-200">
          <div>
            <h2
              id="move-items-title"
              className="text-lg font-bold text-zinc-950"
            >
              {t('Split or merge')}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">{label(order)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('move')}
              className={`${choice(mode === 'move')} text-center`}
            >
              {t('Move items')}
            </button>
            <button
              type="button"
              onClick={() => setMode('merge')}
              className={`${choice(mode === 'merge')} text-center`}
            >
              {t('Merge orders')}
            </button>
          </div>

          {mode === 'move' ? (
            <>
              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-xl">
                {lines.map((line) => {
                  const chosen = qty[line.lineId] ?? 0;
                  const set = (n: number) =>
                    setQty((prev) => ({
                      ...prev,
                      [line.lineId]: Math.min(Math.max(n, 1), line.quantity),
                    }));
                  return (
                    <div
                      key={line.lineId}
                      className="flex items-center justify-between gap-3 px-3"
                    >
                      <button
                        type="button"
                        aria-pressed={chosen > 0}
                        onClick={() =>
                          setQty((prev) => ({
                            ...prev,
                            [line.lineId]: chosen ? 0 : line.quantity,
                          }))
                        }
                        className="flex-1 min-w-0 min-h-[52px] py-2 flex items-center gap-3 text-left"
                      >
                        <span
                          className={`w-6 h-6 shrink-0 rounded-md border flex items-center justify-center ${
                            chosen
                              ? 'bg-brand-900 border-brand-900 text-white'
                              : 'border-zinc-300'
                          }`}
                        >
                          {chosen > 0 && <Check className="w-4 h-4" />}
                        </span>
                        <span className="text-sm font-medium text-zinc-900">
                          {line.quantity}x {line.name}
                        </span>
                      </button>
                      {chosen > 0 && line.quantity > 1 && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${line.name}`}
                            onClick={() => set(chosen - 1)}
                            className="min-w-[40px] min-h-[40px] rounded-lg border border-zinc-200 flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm font-semibold tabular-nums">
                            {chosen}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase quantity for ${line.name}`}
                            onClick={() => set(chosen + 1)}
                            className="min-w-[40px] min-h-[40px] rounded-lg border border-zinc-200 flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-500 mb-2">
                  {t('Move to')}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {targets.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      aria-pressed={target === x.id}
                      onClick={() => setTarget(x.id)}
                      className={choice(target === x.id)}
                    >
                      {x.label}
                    </button>
                  ))}
                </div>
              </div>
              {mustLeaveOne && (
                <p className="text-xs font-medium text-amber-800">
                  {t('Leave at least one item on this order.')}
                </p>
              )}
            </>
          ) : others.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">
              {t('There is no other open order to merge.')}
            </p>
          ) : (
            <div>
              <p className="text-xs font-semibold text-zinc-500 mb-2">
                {t('Bring all items from')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {others.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={from === o.id}
                    onClick={() => setFrom(o.id)}
                    className={choice(from === o.id)}
                  >
                    {label(o)}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500 mt-3">
                {t('The other order closes and its table is freed.')}
              </p>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-zinc-200">
          <button
            type="button"
            disabled={!ready || saving}
            onClick={() => void submit()}
            className="w-full min-h-[48px] rounded-xl bg-brand-900 hover:bg-brand-800 disabled:bg-brand-900/40 text-white text-sm font-semibold flex items-center justify-center gap-2"
          >
            {saving && <Spinner />}
            {mode === 'merge' ? t('Merge orders') : t('Move items')}
          </button>
        </div>
      </div>
    </div>
  );
}
