'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  Printer,
  QrCode,
  Receipt,
  Wallet,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { rmsApiClient } from '../services/rmsApi';
import {
  BillDocumentSummary,
  BillSummary,
  CashierSessionSummary,
  PaymentResultSummary,
  RmsApiConfig,
} from '../types/pos';

interface PaymentSessionModalProps {
  isOpen: boolean;
  orderId: string | null;
  orderLabel?: string;
  apiConfig: RmsApiConfig;
  cashierSession: CashierSessionSummary | null;
  canOperateCash: boolean;
  canCreatePayments: boolean;
  onSessionChanged: (next: CashierSessionSummary | null) => void;
  onPaymentCompleted: () => Promise<void> | void;
  onClose: () => void;
}

const PAYMENT_METHODS = [
  { code: 'CASH_USD', label: 'Cash USD', currency: 'USD' as const, isCash: true, Icon: Banknote },
  { code: 'CASH_KHR', label: 'Cash KHR', currency: 'KHR' as const, isCash: true, Icon: Banknote },
  { code: 'KHQR', label: 'KHQR', currency: 'USD' as const, isCash: false, Icon: QrCode },
  { code: 'CARD', label: 'Card', currency: 'USD' as const, isCash: false, Icon: CreditCard },
  { code: 'BANK_TRANSFER', label: 'Bank', currency: 'USD' as const, isCash: false, Icon: Landmark },
];

export function PaymentSessionModal({
  isOpen,
  orderId,
  orderLabel,
  apiConfig,
  cashierSession,
  canOperateCash,
  canCreatePayments,
  onSessionChanged,
  onPaymentCompleted,
  onClose,
}: PaymentSessionModalProps) {
  const { t } = useI18n();
  const [bills, setBills] = useState<BillSummary[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string>('');
  const [methodCode, setMethodCode] = useState<string>('CASH_USD');
  const [currency, setCurrency] = useState<'USD' | 'KHR'>('USD');
  const [amountTendered, setAmountTendered] = useState<string>('');
  const [changeCurrency, setChangeCurrency] = useState<'USD' | 'KHR'>('USD');
  const [reference, setReference] = useState<string>('');
  const [cardLast4, setCardLast4] = useState<string>('');
  const [floatUsd, setFloatUsd] = useState<string>('100.00');
  const [floatKhr, setFloatKhr] = useState<string>('200000');
  const [countUsd, setCountUsd] = useState<string>('');
  const [countKhr, setCountKhr] = useState<string>('');
  const [closedSummary, setClosedSummary] = useState<CashierSessionSummary | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentResultSummary | null>(null);
  const [previewDoc, setPreviewDoc] = useState<BillDocumentSummary | null>(null);
  const [printedReceiptBills, setPrintedReceiptBills] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>('');

  const loadBills = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setError('');
    try {
      let existing = await rmsApiClient.fetchOrderBills(apiConfig, orderId);
      if (existing.length === 0 && canCreatePayments) {
        existing = await rmsApiClient.generateOrderBills(apiConfig, orderId, 'single', 1);
      }
      setBills(existing);
      const firstUnpaid = existing.find((b) => b.balance > 0) ?? existing[0];
      setSelectedBillId(firstUnpaid?.id ?? '');
      if (firstUnpaid) {
        setAmountTendered(firstUnpaid.balance.toFixed(2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bills.');
    } finally {
      setLoading(false);
    }
  }, [apiConfig, canCreatePayments, orderId]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPaymentResult(null);
    setPreviewDoc(null);
    setClosedSummary(null);
    setReference('');
    setCardLast4('');
    if (orderId) {
      void loadBills();
    } else {
      setBills([]);
      setSelectedBillId('');
    }
  }, [isOpen, orderId, loadBills]);

  if (!isOpen) return null;

  const selectedBill = bills.find((b) => b.id === selectedBillId) ?? bills[0];
  const activeMethod =
    PAYMENT_METHODS.find((m) => m.code === methodCode) ?? PAYMENT_METHODS[0];

  const handleSplit = async (mode: 'single' | 'equal' | 'seats', parts = 1) => {
    if (!orderId) return;
    setBusy(true);
    setError('');
    try {
      const nextBills = await rmsApiClient.generateOrderBills(
        apiConfig,
        orderId,
        mode,
        parts,
      );
      setBills(nextBills);
      const firstUnpaid = nextBills.find((b) => b.balance > 0) ?? nextBills[0];
      setSelectedBillId(firstUnpaid?.id ?? '');
      if (firstUnpaid) {
        setAmountTendered(firstUnpaid.balance.toFixed(2));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to split bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSession = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const opened = await rmsApiClient.openCashierSession(apiConfig, {
        USD: floatUsd || '0',
        KHR: floatKhr || '0',
      });
      onSessionChanged(opened);
      setClosedSummary(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open cashier session.');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!cashierSession) return;
    setBusy(true);
    setError('');
    try {
      const closed = await rmsApiClient.closeCashierSession(
        apiConfig,
        cashierSession.id,
        {
          USD: countUsd || '0',
          KHR: countKhr || '0',
        },
      );
      setClosedSummary(closed);
      onSessionChanged(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close cashier session.');
    } finally {
      setBusy(false);
    }
  };

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBill) return;
    setBusy(true);
    setError('');
    try {
      const res = await rmsApiClient.createPayment(apiConfig, {
        billId: selectedBill.id,
        method: methodCode,
        currency,
        amountTendered: activeMethod.isCash ? amountTendered : undefined,
        changeCurrency: activeMethod.isCash ? changeCurrency : undefined,
        reference: reference.trim() || undefined,
        cardLast4:
          methodCode === 'CARD' && cardLast4.trim()
            ? cardLast4.trim()
            : undefined,
      });
      setPaymentResult(res);
      await loadBills();
      await onPaymentCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  };

  const triggerBrowserPrint = () => {
    if (typeof window === 'undefined') return;
    document.body.classList.add('pos-printing');
    const cleanup = () => {
      document.body.classList.remove('pos-printing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1200);
    }, 80);
  };

  const handlePrintBill = async (billId: string) => {
    if (!canCreatePayments) return;
    setBusy(true);
    setError('');
    try {
      await rmsApiClient.printBill(apiConfig, billId);
      const doc = await rmsApiClient.fetchBillDocument(apiConfig, billId);
      setPreviewDoc(doc);
      await loadBills();
      await onPaymentCompleted();
      triggerBrowserPrint();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to print bill.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintReceipt = async (billId: string, forceReprint = false) => {
    if (!canCreatePayments) return;
    setBusy(true);
    setError('');
    try {
      const shouldReprint =
        forceReprint || Boolean(printedReceiptBills[billId]);
      if (shouldReprint) {
        await rmsApiClient.reprintReceipt(apiConfig, billId);
      }
      const doc = await rmsApiClient.fetchBillDocument(apiConfig, billId);
      setPreviewDoc(doc);
      setPrintedReceiptBills((prev) => ({ ...prev, [billId]: true }));
      triggerBrowserPrint();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to print receipt.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={orderId ? t('Take Payment') : t('Cashier Session')}
      className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white border border-zinc-200 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800">
              {orderId ? (
                <Receipt className="w-4 h-4" />
              ) : (
                <Wallet className="w-4 h-4" />
              )}
            </span>
            <div>
              <h2 className="text-base font-bold text-zinc-950">
                {orderId ? t('Take Payment') : t('Cashier Session')}
              </h2>
              {orderLabel && (
                <p className="text-xs text-zinc-500">{orderLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className="min-w-[38px] min-h-[38px] rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {/* Cashier Session Panel */}
          {canOperateCash && (
            <section className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-800" />
                  <span className="text-xs font-semibold text-zinc-900">
                    {t('Cashier Session')}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    cashierSession
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {cashierSession ? t('Session Open') : t('No Open Session')}
                </span>
              </div>

              {!cashierSession ? (
                <form onSubmit={handleOpenSession} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-[11px] font-medium text-zinc-600">
                        {t('Opening Float USD')}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={floatUsd}
                        onChange={(e) => setFloatUsd(e.target.value)}
                        className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm font-mono border border-zinc-200 rounded-xl bg-white"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-medium text-zinc-600">
                        {t('Opening Float KHR')}
                      </span>
                      <input
                        type="number"
                        step="100"
                        min="0"
                        value={floatKhr}
                        onChange={(e) => setFloatKhr(e.target.value)}
                        className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm font-mono border border-zinc-200 rounded-xl bg-white"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                  >
                    {t('Open Session')}
                  </button>
                </form>
              ) : (
                !orderId && (
                  <form onSubmit={handleCloseSession} className="space-y-3 pt-1">
                    <p className="text-xs text-zinc-600 font-mono">
                      USD {(cashierSession.floats.USD ?? 0).toFixed(2)} · KHR{' '}
                      {(cashierSession.floats.KHR ?? 0).toLocaleString()}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-[11px] font-medium text-zinc-600">
                          {t('Counted Cash USD')}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={countUsd}
                          onChange={(e) => setCountUsd(e.target.value)}
                          className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm font-mono border border-zinc-200 rounded-xl bg-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-medium text-zinc-600">
                          {t('Counted Cash KHR')}
                        </span>
                        <input
                          type="number"
                          step="100"
                          min="0"
                          required
                          value={countKhr}
                          onChange={(e) => setCountKhr(e.target.value)}
                          className="mt-1 w-full min-h-[40px] px-3 py-1.5 text-sm font-mono border border-zinc-200 rounded-xl bg-white"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] px-4 py-2 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-red-900 text-xs font-semibold transition-colors"
                    >
                      {t('Close Session (Blind Count)')}
                    </button>
                  </form>
                )
              )}

              {closedSummary?.results && (
                <div className="pt-2 border-t border-zinc-200 text-xs space-y-1 font-mono">
                  {closedSummary.results.map((r) => (
                    <p key={r.currency} className="text-zinc-700">
                      {r.currency}: Expected {r.expected} · Counted {r.counted}{' '}
                      · Variance {r.variance}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Bill & Payment Flow */}
          {orderId && (
            <section className="space-y-4">
              {paymentResult && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <CheckCircle2 className="w-4 h-4 text-emerald-800" />
                      <span>{t('Payment Confirmed')}</span>
                    </div>
                    {canCreatePayments && selectedBill?.receiptNo && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePrintReceipt(selectedBill.id, false)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>
                            {printedReceiptBills[selectedBill.id]
                              ? t('Reprint Receipt')
                              : t('Print Receipt')}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="text-xs font-mono space-y-0.5 text-emerald-900">
                    {paymentResult.receiptNo && (
                      <p>
                        {t('Receipt No')}: {paymentResult.receiptNo}
                      </p>
                    )}
                    <p>
                      {paymentResult.currency}{' '}
                      {paymentResult.amountApplied.toLocaleString()} (
                      {paymentResult.method})
                    </p>
                    {paymentResult.change &&
                      Number(paymentResult.change.amount) > 0 && (
                        <p className="font-bold">
                          {t('Change')}: {paymentResult.change.currency}{' '}
                          {paymentResult.change.amount}
                        </p>
                      )}
                  </div>
                </div>
              )}

              {loading ? (
                <p className="text-sm text-zinc-500 text-center py-6">
                  {t('Processing...')}
                </p>
              ) : (
                <>
                  {bills.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-zinc-700">
                          {t('Generate Bill')}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSplit('single', 1)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700"
                          >
                            {t('Single Bill')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSplit('equal', 2)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700"
                          >
                            {t('Split 2')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSplit('equal', 3)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700"
                          >
                            {t('Split 3')}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSplit('seats', 1)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700"
                          >
                            {t('Split by Seats')}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {bills.map((bill) => {
                          const selected = bill.id === selectedBill?.id;
                          const isPaid = bill.balance <= 0;
                          return (
                            <button
                              key={bill.id}
                              type="button"
                              onClick={() => {
                                setSelectedBillId(bill.id);
                                setAmountTendered(bill.balance.toFixed(2));
                              }}
                              className={`text-left p-3 rounded-xl border transition-all ${
                                selected
                                  ? 'border-emerald-900 bg-emerald-50/70 shadow-2xs'
                                  : 'border-zinc-200 bg-white hover:border-zinc-400'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs font-mono">
                                <span className="font-bold text-zinc-950">
                                  {bill.billNo}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                    isPaid
                                      ? 'bg-emerald-900 text-white'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {isPaid ? t('Paid') : t('Unpaid')}
                                </span>
                              </div>
                              <div className="mt-1.5 flex items-baseline justify-between text-xs text-zinc-600 font-mono tabular-nums">
                                <span>
                                  {bill.currency} {bill.total.toFixed(2)}
                                  {(bill.printedCount ?? 0) > 0
                                    ? ` · ${t('Printed {count}x', {
                                        count: bill.printedCount ?? 0,
                                      })}`
                                    : ''}
                                </span>
                                <span className="font-bold text-zinc-950">
                                  {t('Balance Due')}: {bill.currency}{' '}
                                  {bill.balance.toFixed(2)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {canCreatePayments && selectedBill && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          {selectedBill.balance > 0 && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePrintBill(selectedBill.id)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{t('Print Bill')}</span>
                            </button>
                          )}
                          {selectedBill.receiptNo && (
                            <>
                              {!printedReceiptBills[selectedBill.id] && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handlePrintReceipt(selectedBill.id, false)
                                  }
                                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>{t('Print Receipt')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handlePrintReceipt(selectedBill.id, true)
                                }
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{t('Reprint Receipt (COPY)')}</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {previewDoc && (
                    <div className="rounded-2xl border border-zinc-300 bg-zinc-50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-700">
                          {previewDoc.kind === 'Receipt'
                            ? t('Receipt Preview')
                            : t('Bill Preview')}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={triggerBrowserPrint}
                            className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>{t('Print Now')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(null)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-xs font-medium text-zinc-600"
                          >
                            {t('Hide')}
                          </button>
                        </div>
                      </div>

                      <div
                        id="pos-printable-slip"
                        className="bg-white border border-zinc-200 rounded-xl p-4 font-mono text-xs text-zinc-900 max-w-sm mx-auto space-y-2.5"
                      >
                        <div className="text-center border-b border-dashed border-zinc-300 pb-2">
                          <p className="font-bold text-sm uppercase">
                            {previewDoc.restaurant.nameEn}
                          </p>
                          <p className="text-[11px] text-zinc-600">
                            {previewDoc.branch.nameEn}
                          </p>
                          {previewDoc.branch.address && (
                            <p className="text-[10px] text-zinc-500">
                              {previewDoc.branch.address}
                            </p>
                          )}
                          {previewDoc.branch.phone && (
                            <p className="text-[10px] text-zinc-500">
                              Tel: {previewDoc.branch.phone}
                            </p>
                          )}
                          <p className="mt-1.5 font-bold uppercase tracking-wider">
                            {previewDoc.kind === 'Receipt'
                              ? t('Official Receipt')
                              : t('Customer Bill')}
                            {previewDoc.copyLabel
                              ? ` (${previewDoc.copyLabel})`
                              : ''}
                          </p>
                        </div>

                        <div className="text-[11px] space-y-0.5 border-b border-dashed border-zinc-300 pb-2">
                          <div className="flex justify-between">
                            <span>{t('Order No')}:</span>
                            <span>#{previewDoc.order.orderNo}</span>
                          </div>
                          {previewDoc.order.table && (
                            <div className="flex justify-between">
                              <span>{t('Table')}:</span>
                              <span>{previewDoc.order.table}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span>{t('Bill No')}:</span>
                            <span>{previewDoc.bill.billNo}</span>
                          </div>
                          {previewDoc.receipt && (
                            <div className="flex justify-between">
                              <span>{t('Receipt No')}:</span>
                              <span>{previewDoc.receipt.receiptNo}</span>
                            </div>
                          )}
                          {previewDoc.order.server && (
                            <div className="flex justify-between">
                              <span>{t('Server')}:</span>
                              <span>{previewDoc.order.server}</span>
                            </div>
                          )}
                          {previewDoc.printedAt && (
                            <div className="flex justify-between">
                              <span>{t('Time')}:</span>
                              <span>{previewDoc.printedAt}</span>
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5 border-b border-dashed border-zinc-300 pb-2">
                          {previewDoc.lines.map((ln, idx) => (
                            <div key={idx} className="space-y-0.5">
                              <div className="flex justify-between gap-2">
                                <span>
                                  {ln.quantity}x {ln.nameEn}
                                  {ln.variant ? ` (${ln.variant})` : ''}
                                </span>
                                <span className="shrink-0">
                                  {previewDoc.totals.currency}{' '}
                                  {ln.amountNet.toFixed(2)}
                                </span>
                              </div>
                              {ln.modifiers.length > 0 && (
                                <p className="text-[10px] text-zinc-500 pl-3">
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
                              {previewDoc.totals.currency}{' '}
                              {previewDoc.totals.subtotal.toFixed(2)}
                            </span>
                          </div>
                          {previewDoc.totals.discount > 0 && (
                            <div className="flex justify-between text-rose-700">
                              <span>{t('Discount')}</span>
                              <span>
                                -{previewDoc.totals.currency}{' '}
                                {previewDoc.totals.discount.toFixed(2)}
                              </span>
                            </div>
                          )}
                          {previewDoc.totals.serviceCharge > 0 && (
                            <div className="flex justify-between">
                              <span>{t('Service Charge')}</span>
                              <span>
                                {previewDoc.totals.currency}{' '}
                                {previewDoc.totals.serviceCharge.toFixed(2)}
                              </span>
                            </div>
                          )}
                          {previewDoc.totals.tax > 0 && (
                            <div className="flex justify-between">
                              <span>{t('Tax')}</span>
                              <span>
                                {previewDoc.totals.currency}{' '}
                                {previewDoc.totals.tax.toFixed(2)}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between font-bold text-xs pt-1">
                            <span>{t('Total')}</span>
                            <span>
                              {previewDoc.totals.currency}{' '}
                              {previewDoc.totals.total.toFixed(2)}
                            </span>
                          </div>
                          {previewDoc.khrRate && (
                            <div className="flex justify-between text-[10px] text-zinc-600">
                              <span>KHR (1$ = {previewDoc.khrRate})</span>
                              <span>
                                {Math.round(
                                  previewDoc.totals.total * previewDoc.khrRate,
                                ).toLocaleString()}
                                ៛
                              </span>
                            </div>
                          )}
                        </div>

                        {previewDoc.payments.length > 0 ? (
                          <div className="space-y-0.5 text-[11px]">
                            {previewDoc.payments.map((p, idx) => (
                              <div key={idx} className="space-y-0.5">
                                <div className="flex justify-between">
                                  <span>{p.method}</span>
                                  <span>
                                    {p.currency} {p.tendered.toLocaleString()}
                                  </span>
                                </div>
                                {p.change > 0 && (
                                  <div className="flex justify-between font-semibold">
                                    <span>{t('Change')}</span>
                                    <span>
                                      {p.changeCurrency}{' '}
                                      {p.change.toLocaleString()}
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
                              {previewDoc.totals.currency}{' '}
                              {previewDoc.totals.balance.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {selectedBill && selectedBill.balance > 0 && canCreatePayments && (
                    <form onSubmit={handlePaySubmit} className="space-y-4 pt-2 border-t border-zinc-200">
                      <div>
                        <p className="text-xs font-semibold text-zinc-700 mb-2">
                          {t('Payment Method')}
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {PAYMENT_METHODS.map((pm) => {
                            const Icon = pm.Icon;
                            const active = pm.code === methodCode;
                            return (
                              <button
                                key={pm.code}
                                type="button"
                                onClick={() => {
                                  setMethodCode(pm.code);
                                  setCurrency(pm.currency);
                                  setChangeCurrency(pm.currency);
                                  if (pm.code === 'CASH_KHR') {
                                    setAmountTendered(
                                      String(Math.round(selectedBill.balance * 4100)),
                                    );
                                  } else {
                                    setAmountTendered(selectedBill.balance.toFixed(2));
                                  }
                                }}
                                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                                  active
                                    ? 'bg-emerald-900 border-emerald-900 text-white shadow-xs'
                                    : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span>{pm.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activeMethod.isCash ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block">
                              <span className="text-xs font-medium text-zinc-600">
                                {t('Amount Tendered')} ({currency})
                              </span>
                              <input
                                type="number"
                                step={currency === 'KHR' ? '100' : '0.01'}
                                min="0.01"
                                required
                                value={amountTendered}
                                onChange={(e) => setAmountTendered(e.target.value)}
                                className="mt-1 w-full min-h-[44px] px-3 py-2 text-sm font-mono font-semibold border border-zinc-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800"
                              />
                            </label>
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {currency === 'USD' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAmountTendered(selectedBill.balance.toFixed(2))
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[11px] font-mono font-semibold"
                                  >
                                    Exact
                                  </button>
                                  {['20', '50', '100'].map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => setAmountTendered(preset)}
                                      className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[11px] font-mono font-semibold"
                                    >
                                      ${preset}
                                    </button>
                                  ))}
                                </>
                              ) : (
                                ['20000', '50000', '100000'].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setAmountTendered(preset)}
                                    className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[11px] font-mono font-semibold"
                                  >
                                    {Number(preset).toLocaleString()}៛
                                  </button>
                                ))
                              )}
                            </div>
                          </div>

                          <div>
                            <span className="text-xs font-medium text-zinc-600 block mb-1">
                              {t('Change Currency')}
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              {(['USD', 'KHR'] as const).map((cur) => (
                                <button
                                  key={cur}
                                  type="button"
                                  onClick={() => setChangeCurrency(cur)}
                                  className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                                    changeCurrency === cur
                                      ? 'bg-emerald-900 border-emerald-900 text-white'
                                      : 'bg-white border-zinc-200 text-zinc-700'
                                  }`}
                                >
                                  {cur}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="block">
                            <span className="text-xs font-medium text-zinc-600">
                              {t('Reference')}
                            </span>
                            <input
                              type="text"
                              value={reference}
                              onChange={(e) => setReference(e.target.value)}
                              placeholder="TXN / Approval Ref"
                              className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-zinc-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800"
                            />
                          </label>
                          {methodCode === 'CARD' && (
                            <label className="block">
                              <span className="text-xs font-medium text-zinc-600">
                                {t('Card Last 4')}
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                value={cardLast4}
                                onChange={(e) =>
                                  setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))
                                }
                                placeholder="1234"
                                className="mt-1 w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-zinc-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-emerald-800"
                              />
                            </label>
                          )}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {busy ? t('Processing...') : t('Confirm Payment')}
                        </span>
                      </button>
                    </form>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
