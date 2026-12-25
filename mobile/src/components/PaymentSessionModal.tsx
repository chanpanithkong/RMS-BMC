'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import { Currency, money, roundKhr } from '../lib/currency';
import { useI18n } from '../lib/i18n';
import { Spinner } from '../lib/useBusy';
import { rmsApiClient } from '../services/rmsApi';
import {
  BillDocumentSummary,
  BillSummary,
  CashierSessionSummary,
  PaymentResultSummary,
  RmsApiConfig,
} from '../types/pos';
import { BillSlip, PAYMENT_LABELS } from './BillSlip';
import { MoneyInput } from './MoneyInput';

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
  { code: 'CASH_USD', currency: 'USD' as const, isCash: true, Icon: Banknote },
  { code: 'CASH_KHR', currency: 'KHR' as const, isCash: true, Icon: Banknote },
  { code: 'KHQR', currency: 'USD' as const, isCash: false, Icon: QrCode },
];

/** Served from the file set by KHQR_IMAGE_PATH. */
const KHQR_IMAGE_URL = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/khqr-image`;

const NOTES: Record<Currency, number[]> = {
  USD: [5, 10, 20, 50, 100],
  KHR: [5000, 10000, 20000, 50000, 100000],
};

/** Round amounts a customer is likely to hand over, just above what is due. */
function quickCash(due: number, currency: Currency): number[] {
  const amounts = NOTES[currency].map((note) => Math.ceil(due / note) * note);
  return [...new Set(amounts)]
    .filter((amount) => amount > due)
    .sort((x, y) => x - y)
    .slice(0, 3);
}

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
  const [khrRate, setKhrRate] = useState<number | null>(null);
  // What was typed, and for which bill and method. Anything else falls back to the full amount due.
  const [typedAmount, setTypedAmount] = useState<{ key: string; value: string } | null>(null);
  const [changeCurrency, setChangeCurrency] = useState<Currency>('USD');
  const [khqrMissing, setKhqrMissing] = useState(false);
  const [splitChoice, setSplitChoice] = useState<string | null>(null);
  const [reference, setReference] = useState<string>('');
  const [floatUsd, setFloatUsd] = useState<string>('100.00');
  const [floatKhr, setFloatKhr] = useState<string>('200000');
  const [countUsd, setCountUsd] = useState<string>('');
  const [countKhr, setCountKhr] = useState<string>('');
  const [closedSummary, setClosedSummary] = useState<CashierSessionSummary | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentResultSummary | null>(null);
  const [paidBillId, setPaidBillId] = useState<string>('');
  const [previewDoc, setPreviewDoc] = useState<BillDocumentSummary | null>(null);
  const [printedReceiptBills, setPrintedReceiptBills] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>('');

  const loadBills = useCallback(async (justPaidId?: string) => {
    if (!orderId) return;
    setLoading(true);
    setError('');
    try {
      let existing = await rmsApiClient.fetchOrderBills(apiConfig, orderId);
      if (existing.length === 0 && canCreatePayments) {
        existing = await rmsApiClient.generateOrderBills(apiConfig, orderId, 'single', 1);
      }
      setBills(existing);
      const firstUnpaid =
        existing.find((b) => b.balance > 0) ??
        existing.find((b) => b.id === justPaidId) ??
        existing[0];
      setSelectedBillId(firstUnpaid?.id ?? '');
      if (firstUnpaid) {
        const doc = await rmsApiClient
          .fetchBillDocument(apiConfig, firstUnpaid.id)
          .catch(() => null);
        setKhrRate(doc?.khrRate ?? null);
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
    setTypedAmount(null);
    setSplitChoice(null);
    setKhqrMissing(false);
    setBills([]);
    if (orderId) {
      void loadBills();
    } else {
      setSelectedBillId('');
    }
  }, [isOpen, orderId, loadBills]);

  if (!isOpen) return null;

  const selectedBill = bills.find((b) => b.id === selectedBillId) ?? bills[0];
  const activeMethod =
    PAYMENT_METHODS.find((m) => m.code === methodCode) ?? PAYMENT_METHODS[0];
  const currency: Currency = activeMethod.currency;

  // The same cash rules as the server: riel is rounded to 100, and change may be in either currency.
  const balance = selectedBill?.balance ?? 0;
  const dueKhr = khrRate ? roundKhr(balance * khrRate) : null;
  const due = currency === 'KHR' ? (dueKhr ?? 0) : balance;
  const amountKey = `${selectedBill?.id}:${balance}:${methodCode}:${khrRate}`;
  const amountTendered =
    typedAmount?.key === amountKey
      ? typedAmount.value
      : currency === 'KHR'
        ? String(due)
        : due.toFixed(2);
  const setAmountTendered = (value: string) =>
    setTypedAmount({ key: amountKey, value });
  const difference = Number((Number(amountTendered) - due).toFixed(2));
  const changeDue = (() => {
    if (difference <= 0) return 0;
    if (currency === changeCurrency) {
      return currency === 'KHR' ? roundKhr(difference) : difference;
    }
    if (!khrRate) return 0;
    return currency === 'USD' ? roundKhr(difference * khrRate) : difference / khrRate;
  })();

  const needsSession = activeMethod.isCash && canOperateCash && !cashierSession;
  const needsRate =
    !khrRate && (currency === 'KHR' || (activeMethod.isCash && changeCurrency === 'KHR'));
  const canPay = Boolean(selectedBill && balance > 0 && canCreatePayments);
  const payDisabled =
    busy ||
    needsSession ||
    needsRate ||
    (activeMethod.isCash ? !(Number(amountTendered) > 0) : !reference.trim());
  const splitLocked = busy || bills.some((b) => b.paidTotal > 0);
  const activeSplit = splitChoice ?? (bills.length === 1 ? 'single' : null);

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
      setSplitChoice(mode === 'equal' ? `equal${parts}` : mode);
      const firstUnpaid = nextBills.find((b) => b.balance > 0) ?? nextBills[0];
      setSelectedBillId(firstUnpaid?.id ?? '');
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
    if (!selectedBill || payDisabled) return;
    setBusy(true);
    setError('');
    try {
      const res = await rmsApiClient.createPayment(apiConfig, {
        billId: selectedBill.id,
        method: methodCode,
        currency,
        amountTendered: activeMethod.isCash ? amountTendered : undefined,
        changeCurrency: activeMethod.isCash ? changeCurrency : undefined,
        reference: activeMethod.isCash ? undefined : reference.trim(),
      });
      setPaymentResult(res);
      setPaidBillId(selectedBill.id);
      setReference('');
      setTypedAmount(null);
      setPreviewDoc(null);
      await loadBills(selectedBill.id);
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

  const secondaryButton =
    'min-h-[42px] px-4 py-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-50 text-zinc-800 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors';
  const primaryButton =
    'min-h-[42px] px-4 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors';

  const splitOptions = [
    { id: 'single', label: t('Single Bill'), go: () => handleSplit('single', 1) },
    { id: 'equal2', label: t('Split 2'), go: () => handleSplit('equal', 2) },
    { id: 'equal3', label: t('Split 3'), go: () => handleSplit('equal', 3) },
    { id: 'seats', label: t('Split by Seats'), go: () => handleSplit('seats', 1) },
  ];

  const breakdown = selectedBill
    ? [
        { label: t('Subtotal'), value: selectedBill.subtotal, always: true },
        { label: t('Discount'), value: -selectedBill.discountTotal },
        { label: t('Service Charge'), value: selectedBill.serviceChargeTotal },
        { label: t('Tax'), value: selectedBill.taxTotal },
      ].filter((row) => row.always || row.value !== 0)
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={orderId ? t('Take Payment') : t('Cashier Session')}
      className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        className={`bg-white rounded-2xl shadow-xl w-full max-h-[92vh] flex flex-col overflow-hidden ${
          orderId ? 'max-w-3xl' : 'max-w-lg'
        }`}
      >
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-zinc-950">
              {orderId ? t('Take Payment') : t('Cashier Session')}
            </h2>
            {orderLabel && (
              <p className="text-sm text-zinc-500 truncate">{orderLabel}</p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {canOperateCash && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  cashierSession ? 'text-emerald-800' : 'text-amber-800'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    cashierSession ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                />
                {cashierSession ? t('Session Open') : t('No Open Session')}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close')}
              className="w-11 h-11 rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {/* Cashier session: opened here when there is none, closed from the session window */}
          {canOperateCash && !cashierSession && (
            <form
              onSubmit={handleOpenSession}
              className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-3"
            >
              <p className="text-sm font-semibold text-zinc-900">
                {t('Open Cashier Session')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MoneyInput
                  label={t('Opening Float USD')}
                  currency="USD"
                  value={floatUsd}
                  onChange={setFloatUsd}
                />
                <MoneyInput
                  label={t('Opening Float KHR')}
                  currency="KHR"
                  value={floatKhr}
                  onChange={setFloatKhr}
                />
              </div>
              <button type="submit" disabled={busy} className={primaryButton}>
                {t('Open Session')}
              </button>
            </form>
          )}

          {canOperateCash && cashierSession && !orderId && (
            <form onSubmit={handleCloseSession} className="space-y-4">
              <p className="flex justify-between gap-3 text-sm text-zinc-600">
                <span>{t('Opening Float')}</span>
                <span className="tabular-nums font-medium text-zinc-950">
                  {money(cashierSession.floats.USD ?? 0, 'USD')} ·{' '}
                  {money(cashierSession.floats.KHR ?? 0, 'KHR')}
                </span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MoneyInput
                  label={t('Counted Cash USD')}
                  currency="USD"
                  value={countUsd}
                  onChange={setCountUsd}
                  required
                />
                <MoneyInput
                  label={t('Counted Cash KHR')}
                  currency="KHR"
                  value={countKhr}
                  onChange={setCountKhr}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full px-4 py-2 rounded-xl border border-red-300 bg-white hover:bg-red-50 disabled:opacity-50 text-red-800 text-sm font-semibold transition-colors"
              >
                {t('Close Session (Blind Count)')}
              </button>
            </form>
          )}

          {closedSummary?.results && (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-xs text-zinc-500 text-right">
                  <th />
                  <th className="font-medium pb-1">{t('Expected')}</th>
                  <th className="font-medium pb-1">{t('Counted')}</th>
                  <th className="font-medium pb-1">{t('Variance')}</th>
                </tr>
              </thead>
              <tbody>
                {closedSummary.results.map((row) => (
                  <tr key={row.currency} className="border-t border-zinc-200 text-right">
                    <td className="py-2 text-left font-medium">{row.currency}</td>
                    <td>{money(row.expected, row.currency)}</td>
                    <td>{money(row.counted, row.currency)}</td>
                    <td className={Number(row.variance) < 0 ? 'text-red-700' : ''}>
                      {money(row.variance, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {orderId && paymentResult && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-4 flex-wrap"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0 text-emerald-800" />
                <div className="text-sm text-zinc-700">
                  <p className="font-semibold text-emerald-950">
                    {t('Payment Confirmed')}
                  </p>
                  <p className="tabular-nums">
                    {money(paymentResult.amountApplied, paymentResult.currency)} ·{' '}
                    {t(PAYMENT_LABELS[paymentResult.method] ?? paymentResult.method)}
                    {paymentResult.receiptNo && ` · ${paymentResult.receiptNo}`}
                  </p>
                </div>
              </div>
              {paymentResult.change && Number(paymentResult.change.amount) > 0 && (
                <div className="text-right">
                  <p className="text-xs text-zinc-600">{t('Change')}</p>
                  <p className="text-2xl font-bold tabular-nums text-zinc-950">
                    {money(paymentResult.change.amount, paymentResult.change.currency)}
                  </p>
                </div>
              )}
            </div>
          )}

          {orderId && loading && bills.length === 0 && (
            <p className="text-sm text-zinc-500 text-center py-10 flex items-center justify-center gap-2">
              <Spinner /> {t('Processing...')}
            </p>
          )}

          {orderId && selectedBill && (
            <div className={canPay ? 'grid grid-cols-1 md:grid-cols-[5fr_7fr] gap-6 md:gap-8' : ''}>
              {/* What is owed */}
              <section className="space-y-5">
                <div>
                  <p className="text-sm text-zinc-600">
                    {balance > 0 ? t('Balance Due') : t('Paid')}
                  </p>
                  <p className="text-4xl font-bold tabular-nums text-zinc-950 mt-1">
                    {money(balance > 0 ? balance : selectedBill.total, selectedBill.currency)}
                  </p>
                  {balance > 0 && dueKhr !== null && (
                    <p className="text-sm tabular-nums text-zinc-500 mt-1">
                      {money(dueKhr, 'KHR')}
                    </p>
                  )}
                </div>

                <dl className="text-sm tabular-nums space-y-1.5">
                  {breakdown.map((row) => (
                    <div key={row.label} className="flex justify-between text-zinc-600">
                      <dt>{row.label}</dt>
                      <dd>{money(row.value, selectedBill.currency)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between font-semibold text-zinc-950 border-t border-zinc-200 pt-2">
                    <dt>{t('Total')}</dt>
                    <dd>{money(selectedBill.total, selectedBill.currency)}</dd>
                  </div>
                  {selectedBill.paidTotal > 0 && balance > 0 && (
                    <div className="flex justify-between text-emerald-800">
                      <dt>{t('Paid')}</dt>
                      <dd>{money(selectedBill.paidTotal, selectedBill.currency)}</dd>
                    </div>
                  )}
                </dl>

                {canPay && (
                  <div>
                    <p className="text-xs font-medium text-zinc-600 mb-1.5">
                      {t('Split Bill')}
                    </p>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100">
                      {splitOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          disabled={splitLocked}
                          aria-pressed={activeSplit === option.id}
                          onClick={() => void option.go()}
                          className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                            activeSplit === option.id
                              ? 'bg-white text-zinc-950 shadow-xs'
                              : 'text-zinc-600 hover:text-zinc-950'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {bills.length > 1 && (
                  <ul className="space-y-1.5">
                    {bills.map((bill, index) => {
                      const selected = bill.id === selectedBill.id;
                      return (
                        <li key={bill.id}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setSelectedBillId(bill.id)}
                            className={`w-full min-h-[46px] px-3.5 rounded-xl border flex items-center justify-between gap-2 text-sm transition-colors ${
                              selected
                                ? 'border-emerald-900 bg-emerald-50'
                                : 'border-zinc-200 hover:border-zinc-400'
                            }`}
                          >
                            <span className="font-medium text-zinc-900">
                              {t('Bill {n}', { n: index + 1 })}
                            </span>
                            <span className="tabular-nums font-semibold">
                              {bill.balance > 0 ? (
                                money(bill.balance, bill.currency)
                              ) : (
                                <span className="text-emerald-800">{t('Paid')}</span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {canCreatePayments && (
                  <div className="flex flex-wrap gap-2">
                    {balance > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePrintBill(selectedBill.id)}
                        className={secondaryButton}
                      >
                        <Printer className="w-4 h-4" />
                        {t('Print Bill')}
                      </button>
                    )}
                    {balance > 0 && paymentResult?.receiptNo && paidBillId !== selectedBill.id && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePrintReceipt(paidBillId)}
                        className={primaryButton}
                      >
                        <Printer className="w-4 h-4" />
                        {t('Print Receipt')}
                      </button>
                    )}
                    {selectedBill.receiptNo && (
                      <>
                        {!printedReceiptBills[selectedBill.id] && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePrintReceipt(selectedBill.id)}
                            className={primaryButton}
                          >
                            <Printer className="w-4 h-4" />
                            {t('Print Receipt')}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePrintReceipt(selectedBill.id, true)}
                          className={secondaryButton}
                        >
                          <Printer className="w-4 h-4" />
                          {t('Reprint Receipt (COPY)')}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </section>

              {/* How it is paid */}
              {canPay && (
                <form id="pos-payment-form" onSubmit={handlePaySubmit} className="space-y-5">
                  <div>
                    <p className="text-xs font-medium text-zinc-600 mb-1.5">
                      {t('Payment Method')}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {PAYMENT_METHODS.map(({ code, currency: methodCurrency, Icon }) => {
                        const active = code === methodCode;
                        return (
                          <button
                            key={code}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setMethodCode(code);
                              setChangeCurrency(methodCurrency);
                            }}
                            className={`min-h-[68px] px-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-sm font-semibold transition-colors ${
                              active
                                ? 'border-emerald-900 bg-emerald-900 text-white'
                                : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500'
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                            {t(PAYMENT_LABELS[code])}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeMethod.isCash ? (
                    <>
                      <div>
                        <MoneyInput
                          label={t('Amount Tendered')}
                          currency={currency}
                          value={amountTendered}
                          onChange={setAmountTendered}
                          required
                          large
                        />
                        <div className="grid grid-cols-4 gap-2 mt-2">
                          {[due, ...quickCash(due, currency)].map((amount, index) => (
                            <button
                              key={amount}
                              type="button"
                              onClick={() =>
                                setAmountTendered(
                                  currency === 'KHR' ? String(amount) : amount.toFixed(2),
                                )
                              }
                              className="min-h-[42px] px-1 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-semibold tabular-nums text-zinc-800 transition-colors"
                            >
                              {index === 0
                                ? t('Exact')
                                : currency === 'USD'
                                  ? `$${amount.toLocaleString('en-US')}`
                                  : money(amount, 'KHR')}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-4">
                        <div>
                          <p className="text-xs font-medium text-zinc-600">
                            {difference < 0 ? t('Still to Pay') : t('Change')}
                          </p>
                          <p
                            aria-live="polite"
                            className={`text-2xl font-bold tabular-nums ${
                              difference < 0 ? 'text-amber-800' : 'text-zinc-950'
                            }`}
                          >
                            {difference < 0
                              ? money(-difference, currency)
                              : money(changeDue, changeCurrency)}
                          </p>
                        </div>
                        <div
                          role="group"
                          aria-label={t('Change Currency')}
                          className="flex gap-1 p-1 rounded-xl bg-zinc-100"
                        >
                          {(['USD', 'KHR'] as const).map((cur) => (
                            <button
                              key={cur}
                              type="button"
                              aria-pressed={changeCurrency === cur}
                              onClick={() => setChangeCurrency(cur)}
                              className={`min-h-[40px] min-w-[60px] rounded-lg text-xs font-semibold transition-colors ${
                                changeCurrency === cur
                                  ? 'bg-white text-zinc-950 shadow-xs'
                                  : 'text-zinc-600 hover:text-zinc-950'
                              }`}
                            >
                              {cur}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                    <div className="flex flex-col items-center gap-3 text-center">
                      {khqrMissing ? (
                        <p className="w-full rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                          {t('The KHQR image could not be loaded. Check KHQR_IMAGE_PATH in the .env file.')}
                        </p>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={KHQR_IMAGE_URL}
                          alt={t('KHQR code for the customer to scan')}
                          onError={() => setKhqrMissing(true)}
                          className="h-56 max-w-full object-contain rounded-xl border border-zinc-200 bg-white p-2"
                        />
                      )}
                      <p className="text-sm text-zinc-700">
                        {t('Ask the customer to scan and pay {amount}', {
                          amount: money(due, currency),
                        })}
                      </p>
                    </div>
                    <label className="block">
                      <span className="text-xs font-medium text-zinc-600">
                        {t('Transaction Reference')}
                      </span>
                      <input
                        type="text"
                        required
                        autoComplete="off"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        className="mt-1.5 w-full min-h-[52px] px-4 text-base border border-zinc-300 rounded-xl bg-white focus:outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/20"
                      />
                      <span className="block mt-1.5 text-xs text-zinc-500">
                        {t("Enter the number shown on the customer's bank app after they pay.")}
                      </span>
                    </label>
                    </>
                  )}
                </form>
              )}
            </div>
          )}

          {previewDoc && (
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-zinc-800">
                  {previewDoc.kind === 'Receipt' ? t('Receipt Preview') : t('Bill Preview')}
                </span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={triggerBrowserPrint} className={secondaryButton}>
                    <Printer className="w-4 h-4" />
                    {t('Print Now')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    className={secondaryButton}
                  >
                    {t('Hide')}
                  </button>
                </div>
              </div>
              <BillSlip doc={previewDoc} />
            </div>
          )}
        </div>

        {orderId && selectedBill && (
          <div className="px-6 py-4 border-t border-zinc-200 space-y-2">
            {canPay && (needsSession || needsRate) && (
              <p className="text-xs text-amber-800 text-center">
                {needsSession
                  ? t('Open a cashier session before taking cash.')
                  : t("No riel exchange rate is set. Ask a manager to enter today's rate.")}
              </p>
            )}
            {canPay ? (
              <button
                type="submit"
                form="pos-payment-form"
                disabled={payDisabled}
                className="w-full min-h-[54px] px-4 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-emerald-900/40 text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {busy && <Spinner />}
                <span className="tabular-nums">
                  {busy
                    ? t('Processing...')
                    : `${t('Confirm Payment')} · ${money(
                        activeMethod.isCash ? Math.min(Number(amountTendered), due) : due,
                        currency,
                      )}`}
                </span>
              </button>
            ) : (
              <button type="button" onClick={onClose} className={`${primaryButton} w-full`}>
                {t('Done')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
