'use client';

import { useI18n } from '../lib/i18n';
import { LiveOrderSummary } from '../types/pos';

/** Shown when one table has separate bills: picks the order that the screen works on. */
export function OrderSwitcher({
  orders,
  currentId,
  currencySymbol,
  onSelect,
}: {
  orders: LiveOrderSummary[];
  currentId?: string;
  currencySymbol: string;
  onSelect: (orderId: string) => void;
}) {
  const { t } = useI18n();
  if (orders.length < 2) return null;
  return (
    <div>
      <p className="text-xs text-zinc-500 mb-2">
        {t('This table has {count} orders', { count: orders.length })}
      </p>
      <div className="flex flex-wrap gap-2">
        {orders.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={o.id === currentId}
            onClick={() => onSelect(o.id)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold tabular-nums transition-colors ${
              o.id === currentId
                ? 'border-brand-900 bg-brand-900 text-white'
                : 'border-zinc-200 bg-white hover:border-zinc-400 text-zinc-700'
            }`}
          >
            #{o.orderNo} · {currencySymbol}
            {o.totals.grandTotal.toFixed(2)}
          </button>
        ))}
      </div>
    </div>
  );
}
