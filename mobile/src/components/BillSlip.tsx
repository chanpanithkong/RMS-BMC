'use client';

import { money, roundKhr } from '../lib/currency';
import { useI18n } from '../lib/i18n';
import { BillDocumentSummary } from '../types/pos';

/** Names for every method a bill may already carry, including ones the tablet no longer offers. */
export const PAYMENT_LABELS: Record<string, string> = {
  CASH_USD: 'Cash USD',
  CASH_KHR: 'Cash KHR',
  KHQR: 'KHQR',
  CARD: 'Card',
  BANK_TRANSFER: 'Bank Transfer',
};

/** The bill or receipt as printed. `pos-printable-slip` is what the print styles show. */
export function BillSlip({ doc }: { doc: BillDocumentSummary }) {
  const { t } = useI18n();
  return (
    <div
      id="pos-printable-slip"
      className="bg-white border border-zinc-200 rounded-xl p-4 font-mono text-xs text-zinc-900 max-w-sm mx-auto space-y-2.5"
    >
      <div className="text-center border-b border-dashed border-zinc-300 pb-2">
        <p className="font-bold text-sm uppercase">
          {doc.restaurant.nameEn}
        </p>
        <p className="text-[11px] text-zinc-600">
          {doc.branch.nameEn}
        </p>
        {doc.branch.address && (
          <p className="text-[11px] text-zinc-500">
            {doc.branch.address}
          </p>
        )}
        {doc.branch.phone && (
          <p className="text-[11px] text-zinc-500">
            Tel: {doc.branch.phone}
          </p>
        )}
        <p className="mt-1.5 font-bold uppercase tracking-wider">
          {doc.kind === 'Receipt'
            ? t('Official Receipt')
            : t('Customer Bill')}
          {doc.copyLabel
            ? ` (${doc.copyLabel})`
            : ''}
        </p>
      </div>

      <div className="text-[11px] space-y-0.5 border-b border-dashed border-zinc-300 pb-2">
        <div className="flex justify-between">
          <span>{t('Order No')}:</span>
          <span>#{doc.order.orderNo}</span>
        </div>
        {doc.order.table && (
          <div className="flex justify-between">
            <span>{t('Table')}:</span>
            <span>{doc.order.table}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>{t('Bill No')}:</span>
          <span>{doc.bill.billNo}</span>
        </div>
        {doc.receipt && (
          <div className="flex justify-between">
            <span>{t('Receipt No')}:</span>
            <span>{doc.receipt.receiptNo}</span>
          </div>
        )}
        {doc.order.server && (
          <div className="flex justify-between">
            <span>{t('Server')}:</span>
            <span>{doc.order.server}</span>
          </div>
        )}
        {doc.printedAt && (
          <div className="flex justify-between">
            <span>{t('Time')}:</span>
            <span>{doc.printedAt}</span>
          </div>
        )}
      </div>

      <div className="space-y-1.5 border-b border-dashed border-zinc-300 pb-2">
        {doc.lines.map((ln, idx) => (
          <div key={idx} className="space-y-0.5">
            <div className="flex justify-between gap-2">
              <span>
                {ln.quantity}x {ln.nameEn}
                {ln.variant ? ` (${ln.variant})` : ''}
              </span>
              <span className="shrink-0">
                {money(ln.amountNet, doc.totals.currency)}
              </span>
            </div>
            {ln.modifiers.length > 0 && (
              <p className="text-[11px] text-zinc-500 pl-3">
                + {ln.modifiers.join(', ')}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-0.5 text-[11px] border-b border-dashed border-zinc-300 pb-2">
        <div className="flex justify-between">
          <span>{t('Subtotal')}</span>
          <span>
            {money(doc.totals.subtotal, doc.totals.currency)}
          </span>
        </div>
        {doc.totals.discount > 0 && (
          <div className="flex justify-between text-rose-700">
            <span>{t('Discount')}</span>
            <span>
              -{money(doc.totals.discount, doc.totals.currency)}
            </span>
          </div>
        )}
        {doc.totals.serviceCharge > 0 && (
          <div className="flex justify-between">
            <span>{t('Service Charge')}</span>
            <span>
              {money(doc.totals.serviceCharge, doc.totals.currency)}
            </span>
          </div>
        )}
        {doc.totals.tax > 0 && (
          <div className="flex justify-between">
            <span>{t('Tax')}</span>
            <span>
              {money(doc.totals.tax, doc.totals.currency)}
            </span>
          </div>
        )}
        <div className="flex justify-between font-bold text-xs pt-1">
          <span>{t('Total')}</span>
          <span>
            {money(doc.totals.total, doc.totals.currency)}
          </span>
        </div>
        {doc.khrRate && (
          <div className="flex justify-between text-[11px] text-zinc-600">
            <span>KHR ($1 = {money(doc.khrRate, 'KHR')})</span>
            <span>
              {money(roundKhr(doc.totals.total * doc.khrRate), 'KHR')}
            </span>
          </div>
        )}
      </div>

      {doc.payments.length > 0 ? (
        <div className="space-y-0.5 text-[11px]">
          {doc.payments.map((p, idx) => (
            <div key={idx} className="space-y-0.5">
              <div className="flex justify-between">
                <span>{t(PAYMENT_LABELS[p.method] ?? p.method)}</span>
                <span>
                  {money(p.tendered, p.currency)}
                </span>
              </div>
              {p.change > 0 && (
                <div className="flex justify-between font-semibold">
                  <span>{t('Change')}</span>
                  <span>
                    {money(p.change, p.changeCurrency ?? p.currency)}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex justify-between font-bold text-xs text-rose-700">
          <span>{t('Balance Due')}</span>
          <span>
            {money(doc.totals.balance, doc.totals.currency)}
          </span>
        </div>
      )}
    </div>
  );
}
