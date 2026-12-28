'use client';

import { FormEvent, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Vault } from 'lucide-react';
import { Currency, money } from '../lib/currency';
import { useI18n } from '../lib/i18n';
import { useBusy } from '../lib/useBusy';
import { rmsApiClient } from '../services/rmsApi';
import {
  CashierSessionSummary,
  CashMovementLine,
  RmsApiConfig,
} from '../types/pos';
import { MoneyInput } from './MoneyInput';
import { Button, Empty, Modal, Problem, TextField, clock } from './ui/kit';

interface DrawerViewProps {
  session: CashierSessionSummary | null;
  apiConfig: RmsApiConfig;
  onSessionChanged: (session: CashierSessionSummary | null) => void;
  onChanged: () => Promise<void>;
}

const CURRENCIES: Currency[] = ['USD', 'KHR'];
const NOTES: Record<Currency, number[]> = {
  USD: [100, 50, 20, 10, 5, 2, 1],
  KHR: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100],
};
const KINDS: {
  kind: CashMovementLine['kind'];
  label: string;
  hint: string;
  Icon: typeof Vault;
}[] = [
  { kind: 'PaidIn', label: 'Put money in', hint: 'For example more change', Icon: ArrowDownLeft },
  { kind: 'PaidOut', label: 'Pay from the drawer', hint: 'For example ice or a taxi', Icon: ArrowUpRight },
  { kind: 'Drop', label: 'Move to the safe', hint: 'When there is too much cash', Icon: Vault },
];

const problemText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** A cashier's own cash drawer. The expected amount stays hidden until the money is counted. */
export function DrawerView({
  session,
  apiConfig,
  onSessionChanged,
  onChanged,
}: DrawerViewProps) {
  const { t } = useI18n();
  const [moving, setMoving] = useState<CashMovementLine['kind'] | null>(null);
  const [counting, setCounting] = useState(false);
  const [closed, setClosed] = useState<CashierSessionSummary | null>(null);
  const [done, setDone] = useState('');

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <h1 className="text-xl font-bold text-zinc-950">{t('Cash drawer')}</h1>

      {done && (
        <p
          role="status"
          className="rounded-xl bg-brand-50 border border-brand-200 px-4 py-3 text-sm font-medium text-brand-950 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {done}
        </p>
      )}
      {closed && !session && <Result session={closed} />}

      {!session ? (
        <OpenDrawer
          apiConfig={apiConfig}
          onOpened={(s) => {
            setClosed(null);
            setDone(t('The drawer is open. You can take cash now.'));
            onSessionChanged(s);
          }}
        />
      ) : (
        <>
          <section className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-brand-900">
                {t('Open since {time}', { time: clock(session.openedAt) })}
              </p>
              <p className="text-sm text-zinc-700 mt-1 tabular-nums">
                {t('Started with {usd} and {khr}', {
                  usd: money(session.floats.USD ?? 0, 'USD'),
                  khr: money(session.floats.KHR ?? 0, 'KHR'),
                })}
              </p>
            </div>
            <Button onClick={() => setCounting(true)}>{t('Count and close')}</Button>
          </section>

          <div className="grid sm:grid-cols-3 gap-3">
            {KINDS.map(({ kind, label, hint, Icon }) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setDone('');
                  setMoving(kind);
                }}
                className="min-h-[76px] rounded-2xl border border-zinc-300 bg-white hover:border-brand-800 px-4 py-3 text-left flex items-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800"
              >
                <Icon className="w-5 h-5 shrink-0 text-brand-900" />
                <span>
                  <span className="block text-sm font-semibold text-zinc-950">{t(label)}</span>
                  <span className="block text-xs text-zinc-600">{t(hint)}</span>
                </span>
              </button>
            ))}
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-800">{t('Money in and out')}</h2>
            {session.movements.length === 0 ? (
              <Empty>{t('Nothing yet. Cash from guests is added by itself.')}</Empty>
            ) : (
              <ul className="bg-white border border-zinc-200 rounded-2xl divide-y divide-zinc-100">
                {[...session.movements].reverse().map((m) => (
                  <li key={m.id} className="px-4 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-950 break-words">{m.reason}</p>
                      <p className="text-xs text-zinc-600">
                        {clock(m.createdAt)} · {t(KINDS.find((k) => k.kind === m.kind)?.label ?? m.kind)}
                      </p>
                    </div>
                    <p className="text-base font-bold tabular-nums whitespace-nowrap text-zinc-950">
                      {m.kind === 'PaidIn' ? '+' : '−'} {money(m.amount, m.currency)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {session && moving && (
        <Movement
          kind={moving}
          sessionId={session.id}
          apiConfig={apiConfig}
          onClose={() => setMoving(null)}
          onDone={async (text) => {
            await onChanged();
            setMoving(null);
            setDone(text);
          }}
        />
      )}
      {session && counting && (
        <CountAndClose
          sessionId={session.id}
          apiConfig={apiConfig}
          onClose={() => setCounting(false)}
          onCounted={(s) => {
            setCounting(false);
            setDone('');
            setClosed(s);
            onSessionChanged(null);
          }}
        />
      )}
    </main>
  );
}

function OpenDrawer({
  apiConfig,
  onOpened,
}: {
  apiConfig: RmsApiConfig;
  onOpened: (session: CashierSessionSummary) => void;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [amounts, setAmounts] = useState<Record<Currency, string>>({ USD: '', KHR: '' });
  const [problem, setProblem] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('open', 'open', async () => {
      setProblem('');
      try {
        onOpened(
          await rmsApiClient.openCashierSession(apiConfig, {
            USD: amounts.USD || '0',
            KHR: amounts.KHR || '0',
          }),
        );
      } catch (err) {
        setProblem(problemText(err));
      }
    });
  };
  return (
    <form
      onSubmit={submit}
      className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4"
    >
      <div>
        <p className="text-base font-bold text-zinc-950">{t('Your drawer is closed')}</p>
        <p className="text-sm text-zinc-700 mt-0.5">
          {t('Count the money in it now, then open it.')}
        </p>
      </div>
      <Problem>{problem}</Problem>
      <div className="grid sm:grid-cols-2 gap-4">
        {CURRENCIES.map((c) => (
          <MoneyInput
            key={c}
            large
            required
            label={c === 'USD' ? t('Dollars in the drawer') : t('Riel in the drawer')}
            currency={c}
            value={amounts[c]}
            onChange={(v) => setAmounts((prev) => ({ ...prev, [c]: v }))}
          />
        ))}
      </div>
      <Button type="submit" className="w-full" busy={is('open')}>
        {t('Open drawer')}
      </Button>
    </form>
  );
}

function CurrencyChoice({
  value,
  onChange,
}: {
  value: Currency;
  onChange: (c: Currency) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-2">
      {CURRENCIES.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          className={`min-h-[48px] rounded-xl border text-sm font-semibold ${
            value === c
              ? 'border-brand-900 bg-brand-900 text-white'
              : 'border-zinc-300 bg-white text-zinc-800'
          }`}
        >
          {c === 'USD' ? t('Dollars') : t('Riel')}
        </button>
      ))}
    </div>
  );
}

function Movement({
  kind,
  sessionId,
  apiConfig,
  onClose,
  onDone,
}: {
  kind: CashMovementLine['kind'];
  sessionId: string;
  apiConfig: RmsApiConfig;
  onClose: () => void;
  onDone: (text: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [currency, setCurrency] = useState<Currency>('USD');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const { label } = KINDS.find((k) => k.kind === kind)!;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('move', 'move', async () => {
      setProblem('');
      try {
        await rmsApiClient.addCashMovement(apiConfig, sessionId, {
          kind,
          currency,
          amount,
          reason: reason.trim(),
        });
        await onDone(t('{amount} is written down', { amount: money(amount, currency) }));
      } catch (err) {
        setProblem(problemText(err));
      }
    });
  };
  return (
    <Modal title={t(label)} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Problem>{problem}</Problem>
        <CurrencyChoice
          value={currency}
          onChange={(c) => {
            setCurrency(c);
            setAmount('');
          }}
        />
        <MoneyInput label={t('Amount')} currency={currency} value={amount} onChange={setAmount} large required />
        <TextField label={t('What is it for?')} value={reason} onChange={setReason} required maxLength={300} />
        <Button
          type="submit"
          className="w-full"
          busy={is('move')}
          disabled={!(Number(amount) > 0) || reason.trim().length < 2}
        >
          {t('Save')}
        </Button>
      </form>
    </Modal>
  );
}

type Notes = Record<Currency, Record<number, string>>;

function CountAndClose({
  sessionId,
  apiConfig,
  onClose,
  onCounted,
}: {
  sessionId: string;
  apiConfig: RmsApiConfig;
  onClose: () => void;
  onCounted: (session: CashierSessionSummary) => void;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [byNotes, setByNotes] = useState(false);
  const [currency, setCurrency] = useState<Currency>('USD');
  const [totals, setTotals] = useState<Record<Currency, string>>({ USD: '', KHR: '' });
  const [notes, setNotes] = useState<Notes>({ USD: {}, KHR: {} });
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState('');

  const noteSum = (c: Currency) =>
    NOTES[c].reduce((sum, n) => sum + n * Number(notes[c][n] || 0), 0);
  const counted: Record<Currency, string> = byNotes
    ? { USD: String(noteSum('USD')), KHR: String(noteSum('KHR')) }
    : { USD: totals.USD || '0', KHR: totals.KHR || '0' };
  const filled = byNotes
    ? CURRENCIES.some((c) => Object.values(notes[c]).some((n) => n !== ''))
    : totals.USD !== '' && totals.KHR !== '';

  const close = () =>
    run('close', 'close', async () => {
      setProblem('');
      try {
        const used = (c: Currency) =>
          Object.fromEntries(
            NOTES[c].filter((n) => Number(notes[c][n]) > 0).map((n) => [String(n), Number(notes[c][n])]),
          );
        onCounted(
          await rmsApiClient.closeCashierSession(
            apiConfig,
            sessionId,
            counted as { USD: string; KHR: string },
            byNotes ? { USD: used('USD'), KHR: used('KHR') } : undefined,
          ),
        );
      } catch (err) {
        setProblem(problemText(err));
        setSure(false);
      }
    });

  return (
    <Modal
      title={sure ? t('Close the drawer with this count?') : t('Count and close')}
      onClose={onClose}
      footer={
        sure ? (
          <>
            <Button tone="plain" disabled={is('close')} onClick={() => setSure(false)}>
              {t('Go back')}
            </Button>
            <Button busy={is('close')} onClick={() => void close()}>
              {t('Close drawer')}
            </Button>
          </>
        ) : (
          <Button disabled={!filled} onClick={() => setSure(true)}>
            {t('Next')}
          </Button>
        )
      }
    >
      <Problem>{problem}</Problem>
      {sure ? (
        <>
          <dl className="space-y-3">
            {CURRENCIES.map((c) => (
              <div key={c} className="flex items-baseline justify-between gap-4">
                <dt className="text-sm text-zinc-700">{c === 'USD' ? t('Dollars') : t('Riel')}</dt>
                <dd className="text-3xl font-bold tabular-nums text-zinc-950">{money(counted[c], c)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-zinc-700">
            {t('You cannot change the count after this.')}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-zinc-700">
            {t('Count all the money in the drawer, with the money you started with.')}
          </p>
          {byNotes ? (
            <>
              <CurrencyChoice value={currency} onChange={setCurrency} />
              <div className="grid grid-cols-2 gap-x-5 gap-y-2">
                {NOTES[currency].map((n) => (
                  <label key={n} className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium tabular-nums text-zinc-800">
                      {currency === 'USD' ? `$${n}` : `${n.toLocaleString('en-US')}៛`} ×
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={notes[currency][n] ?? ''}
                      onChange={(e) => {
                        const value = e.target.value.replace(/\D/g, '').slice(0, 5);
                        setNotes((prev) => ({
                          ...prev,
                          [currency]: { ...prev[currency], [n]: value },
                        }));
                      }}
                      className="w-20 min-h-[44px] rounded-xl border border-zinc-300 px-3 text-right text-base tabular-nums focus:outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20"
                    />
                  </label>
                ))}
              </div>
              {CURRENCIES.map((c) => (
                <p key={c} className="flex justify-between text-sm font-semibold tabular-nums text-zinc-950">
                  <span>{c === 'USD' ? t('Dollars') : t('Riel')}</span>
                  <span>{money(noteSum(c), c)}</span>
                </p>
              ))}
            </>
          ) : (
            CURRENCIES.map((c) => (
              <MoneyInput
                key={c}
                large
                label={c === 'USD' ? t('Dollars in the drawer') : t('Riel in the drawer')}
                currency={c}
                value={totals[c]}
                onChange={(v) => setTotals((prev) => ({ ...prev, [c]: v }))}
              />
            ))
          )}
          <button
            type="button"
            onClick={() => setByNotes((v) => !v)}
            className="min-h-[44px] text-sm font-semibold text-brand-900 underline underline-offset-4"
          >
            {byNotes ? t('Type the total instead') : t('Count by notes')}
          </button>
        </>
      )}
    </Modal>
  );
}

function Result({ session }: { session: CashierSessionSummary }) {
  const { t } = useI18n();
  const waiting = session.status === 'ClosingPendingApproval';
  return (
    <section
      role="status"
      className={`rounded-2xl border p-5 space-y-3 ${
        waiting ? 'bg-amber-50 border-amber-200' : 'bg-brand-50 border-brand-200'
      }`}
    >
      <div>
        <p className="text-base font-bold text-zinc-950">{t('The drawer is closed')}</p>
        {waiting && (
          <p className="text-sm text-amber-900 mt-0.5">
            {t('The difference is too big. A manager has been told and must approve it.')}
          </p>
        )}
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-zinc-600 text-right">
            <th />
            <th className="font-medium pb-1">{t('Expected')}</th>
            <th className="font-medium pb-1">{t('Counted')}</th>
            <th className="font-medium pb-1">{t('Difference')}</th>
          </tr>
        </thead>
        <tbody>
          {(session.results ?? []).map((row) => (
            <tr key={row.currency} className="border-t border-zinc-900/10 text-right">
              <td className="py-2 text-left font-medium">
                {row.currency === 'USD' ? t('Dollars') : t('Riel')}
              </td>
              <td>{money(row.expected, row.currency)}</td>
              <td>{money(row.counted, row.currency)}</td>
              <td className={`font-bold ${Number(row.variance) < 0 ? 'text-red-700' : ''}`}>
                {money(row.variance, row.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
