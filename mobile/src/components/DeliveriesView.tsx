'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Check, MapPin, Phone } from 'lucide-react';
import { money } from '../lib/currency';
import { useI18n } from '../lib/i18n';
import { useBusy } from '../lib/useBusy';
import { rmsApiClient } from '../services/rmsApi';
import { DeliveryCard, RiderOption, RmsApiConfig } from '../types/pos';
import { Button, Empty, Modal, Problem, TextField, clock } from './ui/kit';

interface DeliveriesViewProps {
  deliveries: DeliveryCard[];
  apiConfig: RmsApiConfig;
  /** Someone who sends riders out sees the whole branch; a rider sees only their own. */
  seesAll: boolean;
  canManage: boolean;
  isRider: boolean;
  canTakePayment: boolean;
  onPay: (orderId: string, label: string) => void;
  onChanged: () => Promise<void>;
}

const STAGES: { status: DeliveryCard['status']; title: string; empty: string }[] = [
  { status: 'PendingAssignment', title: 'Choose a rider', empty: 'Every delivery has a rider.' },
  { status: 'Assigned', title: 'Waiting to leave', empty: 'Nothing is waiting to leave.' },
  { status: 'OutForDelivery', title: 'On the way', empty: 'No rider is on the way.' },
];

const problemText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

const cooked = (d: DeliveryCard) => d.kitchenStatus === 'Ready';

export function DeliveriesView({
  deliveries,
  apiConfig,
  seesAll,
  canManage,
  isRider,
  canTakePayment,
  onPay,
  onChanged,
}: DeliveriesViewProps) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [choosing, setChoosing] = useState<DeliveryCard | null>(null);
  const [arrived, setArrived] = useState<DeliveryCard | null>(null);
  const [failing, setFailing] = useState<DeliveryCard | null>(null);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');

  const failed = deliveries.filter((d) => d.status === 'Failed');
  const unpaid = deliveries.filter((d) => d.status === 'Delivered');

  const act = (d: DeliveryCard, action: 'out' | 'redeliver', text: string) =>
    run(d.id, action, async () => {
      setProblem('');
      setDone('');
      try {
        await rmsApiClient.updateDelivery(apiConfig, d.id, action);
        setDone(text);
      } catch (err) {
        setProblem(problemText(err));
      }
      await onChanged();
    });

  const finish = async (text: string) => {
    await onChanged();
    setProblem('');
    setDone(text);
    setChoosing(null);
    setArrived(null);
    setFailing(null);
  };

  const mayMove = canManage || isRider;

  const actions = (d: DeliveryCard) => {
    const waiting = is(d.id);
    if (d.status === 'PendingAssignment' && canManage) {
      return (
        <Button className="w-full" disabled={waiting} onClick={() => setChoosing(d)}>
          {t('Choose a rider')}
        </Button>
      );
    }
    if (d.status === 'Assigned' && mayMove) {
      return (
        <>
          <Button
            className="w-full"
            busy={is(d.id, 'out')}
            disabled={waiting || !cooked(d)}
            onClick={() =>
              void act(d, 'out', t('Order {no} is on the way', { no: d.orderNo }))
            }
          >
            {t('Leave now')}
          </Button>
          {!cooked(d) && (
            <p className="text-sm font-medium text-amber-800">
              {t('The kitchen is not finished yet.')}
            </p>
          )}
        </>
      );
    }
    if (d.status === 'OutForDelivery' && mayMove) {
      return (
        <div className="flex gap-2">
          <Button className="flex-1" disabled={waiting} onClick={() => setArrived(d)}>
            {t('Delivered')}
          </Button>
          <Button tone="plain" disabled={waiting} onClick={() => setFailing(d)}>
            {t('Problem')}
          </Button>
        </div>
      );
    }
    if (d.status === 'Failed' && canManage) {
      return (
        <Button
          className="w-full"
          tone="plain"
          busy={is(d.id, 'redeliver')}
          disabled={waiting}
          onClick={() =>
            void act(d, 'redeliver', t('Order {no} can go out again', { no: d.orderNo }))
          }
        >
          {t('Send again')}
        </Button>
      );
    }
    if (d.status === 'Delivered' && canTakePayment) {
      return (
        <Button
          className="w-full"
          onClick={() =>
            onPay(d.orderId, [`#${d.orderNo}`, d.customerName].filter(Boolean).join(' · '))
          }
        >
          {t('Take Payment')}
        </Button>
      );
    }
    return null;
  };

  const card = (d: DeliveryCard) => (
    <article
      key={d.id}
      className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-zinc-950 break-words">
            {d.customerName ?? t('Guest')}
          </p>
          <p className="text-sm text-zinc-600 tabular-nums">
            #{d.orderNo}
            {d.riderName && seesAll ? ` · ${d.riderName}` : ''}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-lg font-bold tabular-nums text-zinc-950">
            {money(d.amountDue > 0 ? d.amountDue : d.orderTotal, 'USD')}
          </p>
          <p
            className={`text-xs font-semibold ${d.amountDue > 0 ? 'text-amber-800' : 'text-brand-900'}`}
          >
            {d.amountDue > 0 ? t('To collect') : t('Paid')}
          </p>
        </div>
      </div>

      <div className="text-sm text-zinc-800 space-y-1">
        <p className="break-words">{d.address}</p>
        {d.landmark && <p className="text-zinc-600 break-words">{d.landmark}</p>}
        {d.scheduledAt && (
          <p className="font-medium">{t('Wanted at {time}', { time: clock(d.scheduledAt) })}</p>
        )}
        {d.status === 'OutForDelivery' && d.outAt && (
          <p className="text-zinc-600">{t('Left at {time}', { time: clock(d.outAt) })}</p>
        )}
        {d.failureReason && d.status === 'Failed' && (
          <p className="font-medium text-red-800 break-words">{t(d.failureReason)}</p>
        )}
      </div>

      {['Assigned', 'OutForDelivery', 'Failed'].includes(d.status) && (
        <div className="flex flex-wrap gap-2">
          <a
            href={`tel:${d.phone}`}
            className="min-h-[44px] flex-1 px-3 rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-800 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Phone className="w-4 h-4" />
            {d.phone}
          </a>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              d.latitude && d.longitude ? `${d.latitude},${d.longitude}` : d.address,
            )}`}
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] flex-1 px-3 rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-800 inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <MapPin className="w-4 h-4" />
            {t('Map')}
          </a>
        </div>
      )}
      {actions(d)}
    </article>
  );

  return (
    <main className="px-3 sm:px-4 py-3 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-zinc-950">
          {seesAll ? t('Deliveries') : t('My deliveries')}
        </h1>
        {!seesAll && (
          <p className="text-sm text-zinc-600 mt-0.5">
            {t('Money to collect: {amount}', {
              amount: money(
                deliveries.reduce((sum, d) => sum + d.amountDue, 0),
                'USD',
              ),
            })}
          </p>
        )}
      </div>

      <Problem>{problem}</Problem>
      {done && (
        <p
          role="status"
          className="rounded-xl bg-brand-50 border border-brand-200 px-4 py-3 text-sm font-medium text-brand-950 flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          {done}
        </p>
      )}

      {!seesAll ? (
        deliveries.length === 0 ? (
          <Empty>{t('You have no deliveries now.')}</Empty>
        ) : (
          <div className="grid gap-3 max-w-xl">
            {[...deliveries]
              .sort(
                (a, b) =>
                  Number(b.status === 'OutForDelivery') -
                  Number(a.status === 'OutForDelivery'),
              )
              .map(card)}
          </div>
        )
      ) : (
        <>
          {failed.length > 0 && (
            <Section title={t('Not delivered')} count={failed.length}>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                {failed.map(card)}
              </div>
            </Section>
          )}
          <div className="grid md:grid-cols-3 gap-5 items-start">
            {STAGES.map((stage) => {
              const rows = deliveries.filter((d) => d.status === stage.status);
              return (
                <Section key={stage.status} title={t(stage.title)} count={rows.length}>
                  <div className="space-y-3">
                    {rows.length === 0 ? <Empty>{t(stage.empty)}</Empty> : rows.map(card)}
                  </div>
                </Section>
              );
            })}
          </div>
          {unpaid.length > 0 && (
            <Section title={t('Money to hand in')} count={unpaid.length}>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                {unpaid.map(card)}
              </div>
            </Section>
          )}
        </>
      )}

      {choosing && (
        <ChooseRider
          delivery={choosing}
          apiConfig={apiConfig}
          onClose={() => setChoosing(null)}
          onDone={(rider) =>
            finish(t('{name} takes order {no}', { name: rider, no: choosing.orderNo }))
          }
        />
      )}
      {arrived && (
        <Arrived
          delivery={arrived}
          apiConfig={apiConfig}
          onClose={() => setArrived(null)}
          onDone={() => finish(t('Order {no} is delivered', { no: arrived.orderNo }))}
        />
      )}
      {failing && (
        <CouldNotDeliver
          delivery={failing}
          apiConfig={apiConfig}
          onClose={() => setFailing(null)}
          onDone={() => finish(t('The restaurant knows about order {no}', { no: failing.orderNo }))}
        />
      )}
    </main>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-800 flex items-center gap-2">
        {title}
        <span className="min-w-6 px-1.5 py-0.5 rounded-full bg-zinc-200 text-center text-xs tabular-nums">
          {count}
        </span>
      </h2>
      {children}
    </section>
  );
}

interface StepProps {
  delivery: DeliveryCard;
  apiConfig: RmsApiConfig;
  onClose: () => void;
}

function ChooseRider({
  delivery,
  apiConfig,
  onClose,
  onDone,
}: StepProps & { onDone: (rider: string) => Promise<void> }) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [riders, setRiders] = useState<RiderOption[] | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let open = true;
    rmsApiClient
      .fetchRiders(apiConfig)
      .then((rows) => open && setRiders(rows))
      .catch((err) => open && setProblem(problemText(err)));
    return () => {
      open = false;
    };
  }, [apiConfig]);
  return (
    <Modal
      title={t('Choose a rider')}
      subtitle={`#${delivery.orderNo} · ${delivery.address}`}
      onClose={onClose}
    >
      <Problem>{problem}</Problem>
      {riders?.length === 0 && (
        <Empty>
          {t('There are no riders yet. A manager can give someone the Delivery Rider role in the Back Office.')}
        </Empty>
      )}
      <div className="grid gap-2">
        {riders?.map((r) => (
          <Button
            key={r.id}
            tone="plain"
            className="!justify-between min-h-[56px]"
            busy={is('assign', r.id)}
            disabled={is('assign')}
            onClick={() =>
              void run('assign', r.id, async () => {
                setProblem('');
                try {
                  await rmsApiClient.updateDelivery(apiConfig, delivery.id, 'assign', {
                    rider_id: r.id,
                  });
                  await onDone(r.name);
                } catch (err) {
                  setProblem(problemText(err));
                }
              })
            }
          >
            <span>{r.name}</span>
            <span className="text-xs font-medium text-zinc-600">
              {r.active === 0 ? t('Free') : t('Deliveries now: {count}', { count: r.active })}
            </span>
          </Button>
        ))}
      </div>
    </Modal>
  );
}

function Arrived({
  delivery,
  apiConfig,
  onClose,
  onDone,
}: StepProps & { onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('ok', 'ok', async () => {
      setProblem('');
      try {
        await rmsApiClient.updateDelivery(apiConfig, delivery.id, 'delivered', {
          recipient_name: name.trim() || null,
        });
        await onDone();
      } catch (err) {
        setProblem(problemText(err));
      }
    });
  };
  return (
    <Modal
      title={t('Delivered?')}
      subtitle={`#${delivery.orderNo} · ${delivery.customerName ?? delivery.phone}`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-5">
        <Problem>{problem}</Problem>
        {delivery.amountDue > 0 ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
            <p className="text-sm text-amber-900">{t('Collect this money first')}</p>
            <p className="text-3xl font-bold tabular-nums text-zinc-950">
              {money(delivery.amountDue, 'USD')}
            </p>
          </div>
        ) : (
          <p className="text-sm font-medium text-brand-900">
            {t('Already paid. Nothing to collect.')}
          </p>
        )}
        <TextField
          label={t('Who took it? (optional)')}
          value={name}
          onChange={setName}
          maxLength={120}
        />
        <Button type="submit" className="w-full" busy={is('ok')}>
          {t('Yes, delivered')}
        </Button>
      </form>
    </Modal>
  );
}

const PROBLEMS = [
  'Nobody answers',
  'Wrong address',
  'Customer does not want it',
  'Accident or damage',
];

function CouldNotDeliver({
  delivery,
  apiConfig,
  onClose,
  onDone,
}: StepProps & { onDone: () => Promise<void> }) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [other, setOther] = useState('');
  const [problem, setProblem] = useState('');
  const send = (key: string, reason: string) =>
    void run('fail', key, async () => {
      setProblem('');
      try {
        await rmsApiClient.updateDelivery(apiConfig, delivery.id, 'failed', { reason });
        await onDone();
      } catch (err) {
        setProblem(problemText(err));
      }
    });
  return (
    <Modal
      title={t('What is the problem?')}
      subtitle={`#${delivery.orderNo} · ${delivery.customerName ?? delivery.phone}`}
      onClose={onClose}
    >
      <Problem>{problem}</Problem>
      <p className="text-sm text-zinc-700">
        {t('The order comes back, and the restaurant decides what to do.')}
      </p>
      <div className="grid gap-2">
        {PROBLEMS.map((p) => (
          <Button
            key={p}
            tone="plain"
            busy={is('fail', p)}
            disabled={is('fail')}
            onClick={() => send(p, p)}
          >
            {t(p)}
          </Button>
        ))}
      </div>
      <TextField label={t('Something else')} value={other} onChange={setOther} maxLength={300} />
      <Button
        tone="danger"
        className="w-full"
        busy={is('fail', 'other')}
        disabled={is('fail') || other.trim().length < 2}
        onClick={() => send('other', other.trim())}
      >
        {t('Could not deliver')}
      </Button>
    </Modal>
  );
}
