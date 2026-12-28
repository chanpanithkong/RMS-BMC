'use client';

import { FormEvent, useState } from 'react';
import { Check, Phone, Plus, Users } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useBusy } from '../lib/useBusy';
import { RmsApiError, rmsApiClient } from '../services/rmsApi';
import {
  DiningTable,
  ReservationCard,
  RmsApiConfig,
  WaitingParty,
} from '../types/pos';
import {
  Button,
  Empty,
  Modal,
  Problem,
  Stepper,
  TextField,
  clock,
} from './ui/kit';

interface DoorViewProps {
  reservations: ReservationCard[];
  waiting: WaitingParty[];
  tables: DiningTable[];
  apiConfig: RmsApiConfig;
  canManage: boolean;
  /** Seating also opens an order. */
  canSeat: boolean;
  onChanged: () => Promise<void>;
}

type Party = {
  kind: 'reservation' | 'waiting';
  id: string;
  name: string;
  size: number;
  tableIds: string[];
};

const LATE_MS = 60_000;

const isFree = (table: DiningTable) =>
  !table.isOutOfService &&
  ['Available', 'Reserved'].includes(table.rawServiceState ?? 'Available');

const problemText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/** The entrance: who is expected today, who is waiting, and one tap to bring them to a table. */
export function DoorView({
  reservations,
  waiting,
  tables,
  apiConfig,
  canManage,
  canSeat,
  onChanged,
}: DoorViewProps) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [seating, setSeating] = useState<Party | null>(null);
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<
    { kind: 'noShow' | 'left'; id: string; name: string } | null
  >(null);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');

  const expected = reservations.filter((r) =>
    ['Requested', 'Confirmed'].includes(r.status),
  );
  const seatedToday = reservations.filter((r) =>
    ['Seated', 'Completed'].includes(r.status),
  ).length;
  const tableNames = (ids: string[]) =>
    ids.map((id) => tables.find((x) => x.id === id)?.number ?? '?').join(' + ');

  const act = (id: string, name: string, work: () => Promise<string>) =>
    run(id, name, async () => {
      setProblem('');
      setDone('');
      try {
        const text = await work();
        await onChanged();
        setDone(text);
      } catch (err) {
        setProblem(problemText(err));
        await onChanged();
      }
    });

  const seatReservation = (r: ReservationCard) => {
    const own = tables.filter((x) => r.tableIds.includes(x.id));
    const party: Party = {
      kind: 'reservation',
      id: r.id,
      name: r.guestName,
      size: r.partySize,
      tableIds: own.every(isFree) ? r.tableIds : [],
    };
    // The table is chosen and free: one tap is enough.
    if (r.tableIds.length > 0 && own.length === r.tableIds.length && own.every(isFree)) {
      void act(r.id, 'seat', async () => {
        await rmsApiClient.seatReservation(apiConfig, r.id);
        return t('{name} is seated at {table}', {
          name: r.guestName,
          table: tableNames(r.tableIds),
        });
      });
    } else {
      setSeating(party);
    }
  };

  return (
    <main className="px-3 sm:px-4 py-3 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">{t('Door')}</h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            {t('Reservations to come: {expected} · seated: {seated} · waiting: {waiting}', {
              expected: expected.length,
              seated: seatedToday,
              waiting: waiting.length,
            })}
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setAdding(true)}>
            <Plus className="w-4 h-4" />
            {t('Add to waiting list')}
          </Button>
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

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <section aria-labelledby="door-waiting" className="space-y-3">
          <h2 id="door-waiting" className="text-sm font-semibold text-zinc-800">
            {t('Waiting now')}
          </h2>
          {waiting.length === 0 && <Empty>{t('Nobody is waiting.')}</Empty>}
          {waiting.map((w, i) => {
            const quoted = w.quotedMinutes || null; // 0: a table was free
            const over = quoted !== null && w.waitedMinutes > quoted;
            return (
              <article
                key={w.id}
                className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-zinc-950 break-words">
                      {i + 1}. {w.name}
                    </p>
                    <Facts size={w.size} phone={w.phone} />
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-lg font-bold tabular-nums ${over ? 'text-red-700' : 'text-zinc-950'}`}
                    >
                      {t('{count} min', { count: w.waitedMinutes })}
                    </p>
                    {quoted !== null && (
                      <p className="text-xs text-zinc-600">
                        {over
                          ? t('Longer than the {count} min we said', { count: quoted })
                          : t('We said {count} min', { count: quoted })}
                      </p>
                    )}
                  </div>
                </div>
                {w.status === 'Notified' && (
                  <p className="text-xs font-medium text-brand-900">
                    {t('Told that the table is ready')}
                  </p>
                )}
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    {canSeat && (
                      <Button
                        className="flex-1 min-w-[130px]"
                        disabled={is(w.id)}
                        onClick={() =>
                          setSeating({
                            kind: 'waiting',
                            id: w.id,
                            name: w.name,
                            size: w.size,
                            tableIds: [],
                          })
                        }
                      >
                        {t('Seat guests')}
                      </Button>
                    )}
                    {w.status === 'Waiting' && (
                      <Button
                        tone="plain"
                        busy={is(w.id, 'notify')}
                        disabled={is(w.id)}
                        onClick={() =>
                          void act(w.id, 'notify', async () => {
                            await rmsApiClient.updateWaiting(apiConfig, w.id, 'notify');
                            return t('{name} is marked as told', { name: w.name });
                          })
                        }
                      >
                        {t('Table is ready')}
                      </Button>
                    )}
                    <Button
                      tone="plain"
                      disabled={is(w.id)}
                      onClick={() => setAsking({ kind: 'left', id: w.id, name: w.name })}
                    >
                      {t('Left')}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </section>

        <section aria-labelledby="door-reservations" className="space-y-3">
          <h2 id="door-reservations" className="text-sm font-semibold text-zinc-800">
            {t('Reservations today')}
          </h2>
          {expected.length === 0 && <Empty>{t('No more reservations today.')}</Empty>}
          {expected.map((r) => {
            const lateBy = Date.now() - new Date(r.reservedAt).getTime();
            const late = lateBy > LATE_MS;
            return (
              <article
                key={r.id}
                className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-zinc-950 break-words">{r.guestName}</p>
                    <Facts size={r.partySize} phone={r.phone} />
                    {r.notes && <p className="text-sm text-zinc-700 mt-1.5 break-words">{r.notes}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-2xl font-bold tabular-nums text-zinc-950">{clock(r.reservedAt)}</p>
                    {late && (
                      <p className="text-xs font-semibold text-red-700">
                        {t('{count} min late', { count: Math.floor(lateBy / 60_000) })}
                      </p>
                    )}
                    <p className="text-sm font-medium text-zinc-700">
                      {r.tableIds.length > 0
                        ? t('Table {table}', { table: tableNames(r.tableIds) })
                        : t('No table yet')}
                    </p>
                  </div>
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    {canSeat && (
                      <Button
                        className="flex-1 min-w-[130px]"
                        busy={is(r.id, 'seat')}
                        disabled={is(r.id)}
                        onClick={() => seatReservation(r)}
                      >
                        {t('Seat guests')}
                      </Button>
                    )}
                    {canSeat && r.tableIds.length > 0 && (
                      <Button
                        tone="plain"
                        disabled={is(r.id)}
                        onClick={() =>
                          setSeating({
                            kind: 'reservation',
                            id: r.id,
                            name: r.guestName,
                            size: r.partySize,
                            tableIds: [],
                          })
                        }
                      >
                        {t('Other table')}
                      </Button>
                    )}
                    {late && (
                      <Button
                        tone="plain"
                        disabled={is(r.id)}
                        onClick={() => setAsking({ kind: 'noShow', id: r.id, name: r.guestName })}
                      >
                        {t('Did not come')}
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      </div>

      {seating && (
        <TablePicker
          party={seating}
          tables={tables}
          onClose={() => setSeating(null)}
          onSeat={async (ids, override) => {
            if (seating.kind === 'waiting') {
              await rmsApiClient.seatWaiting(apiConfig, seating.id, ids, override);
            } else {
              await rmsApiClient.seatReservation(apiConfig, seating.id, ids);
            }
            await onChanged();
            setProblem('');
            setDone(
              t('{name} is seated at {table}', { name: seating.name, table: tableNames(ids) }),
            );
            setSeating(null);
          }}
        />
      )}

      {adding && (
        <AddParty
          onClose={() => setAdding(false)}
          onAdd={async (party) => {
            await rmsApiClient.addWaiting(apiConfig, party);
            await onChanged();
            setProblem('');
            setDone(t('{name} is on the waiting list', { name: party.name }));
            setAdding(false);
          }}
        />
      )}

      {asking && (
        <Modal
          title={
            asking.kind === 'noShow'
              ? t('{name} did not come?', { name: asking.name })
              : t('{name} left?', { name: asking.name })
          }
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button tone="plain" onClick={() => setAsking(null)}>
                {t('Go back')}
              </Button>
              <Button
                tone="danger"
                onClick={() => {
                  const { kind, id, name } = asking;
                  setAsking(null);
                  void act(id, kind, async () => {
                    if (kind === 'noShow') await rmsApiClient.markNoShow(apiConfig, id);
                    else await rmsApiClient.updateWaiting(apiConfig, id, 'left');
                    return kind === 'noShow'
                      ? t('{name} is marked as not coming', { name })
                      : t('{name} is off the waiting list', { name });
                  });
                }}
              >
                {asking.kind === 'noShow' ? t('Did not come') : t('Left')}
              </Button>
            </>
          }
        >
          <p className="text-sm text-zinc-700">
            {asking.kind === 'noShow'
              ? t('The reservation closes and its table is free for others.')
              : t('They are taken off the waiting list.')}
          </p>
        </Modal>
      )}
    </main>
  );
}

function Facts({ size, phone }: { size: number; phone: string | null }) {
  const { t } = useI18n();
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-700">
      <span className="inline-flex items-center gap-1.5">
        <Users className="w-4 h-4 text-zinc-500" />
        {t('{count} people', { count: size })}
      </span>
      {phone && (
        <a
          href={`tel:${phone}`}
          className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-brand-900 underline-offset-2 hover:underline"
        >
          <Phone className="w-4 h-4" />
          {phone}
        </a>
      )}
    </p>
  );
}

function TablePicker({
  party,
  tables,
  onSeat,
  onClose,
}: {
  party: Party;
  tables: DiningTable[];
  onSeat: (tableIds: string[], override: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const free = tables
    .filter(isFree)
    .sort((a, b) => a.capacity - b.capacity || a.number.localeCompare(b.number));
  const [picked, setPicked] = useState<string[]>(() => {
    if (party.tableIds.length > 0) return party.tableIds;
    const fit = free.find(
      (x) => x.capacity >= party.size && x.rawServiceState !== 'Reserved',
    );
    return fit ? [fit.id] : [];
  });
  const [problem, setProblem] = useState<{ text: string; code: string } | null>(null);
  // A table can be taken by someone else while this window is open.
  const chosen = free.filter((x) => picked.includes(x.id));
  const seats = chosen.reduce((sum, x) => sum + x.capacity, 0);
  const enough = chosen.length > 0 && seats >= party.size;

  const seat = (override: boolean) =>
    run('seat', 'seat', async () => {
      setProblem(null);
      try {
        await onSeat(
          picked.filter((id) => chosen.some((x) => x.id === id)),
          override,
        );
      } catch (err) {
        setProblem({
          text: problemText(err),
          code: err instanceof RmsApiError ? err.code : '',
        });
      }
    });

  return (
    <Modal
      title={t('Choose a table')}
      subtitle={`${party.name} · ${t('{count} people', { count: party.size })}`}
      onClose={onClose}
      footer={
        problem?.code === 'TABLE_RESERVED_SOON' ? (
          <Button tone="danger" busy={is('seat')} onClick={() => void seat(true)}>
            {t('Seat here anyway')}
          </Button>
        ) : (
          <Button busy={is('seat')} disabled={!enough} onClick={() => void seat(false)}>
            {chosen.length > 0
              ? t('Seat at {table}', { table: chosen.map((x) => x.number).join(' + ') })
              : t('Seat guests')}
          </Button>
        )
      }
    >
      <Problem>{problem?.text}</Problem>
      {free.length === 0 ? (
        <Empty>{t('No table is free now.')}</Empty>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {free.map((x) => {
              const on = picked.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setProblem(null);
                    setPicked((prev) =>
                      on
                        ? prev.filter((id) => id !== x.id)
                        : x.capacity >= party.size
                          ? [x.id]
                          : [
                              // small tables are put together; a big one replaces them
                              ...prev.filter(
                                (id) => (free.find((f) => f.id === id)?.capacity ?? 0) < party.size,
                              ),
                              x.id,
                            ],
                    );
                  }}
                  className={`min-h-[72px] rounded-xl border px-2 py-2 text-center transition-colors ${
                    on
                      ? 'border-brand-900 bg-brand-900 text-white'
                      : 'border-zinc-300 bg-white hover:border-zinc-500 text-zinc-900'
                  }`}
                >
                  <span className="block text-lg font-bold">{x.number}</span>
                  <span className={`block text-xs ${on ? 'text-white/85' : 'text-zinc-600'}`}>
                    {t('{count} seats', { count: x.capacity })}
                  </span>
                  {x.rawServiceState === 'Reserved' && (
                    <span className={`block text-xs font-semibold ${on ? 'text-white' : 'text-amber-800'}`}>
                      {t('Reserved')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!enough && (
            <p className="text-sm font-medium text-amber-800">
              {t('{seats} of {people} seats. Choose more tables to put them together.', {
                seats,
                people: party.size,
              })}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}

function AddParty({
  onAdd,
  onClose,
}: {
  onAdd: (party: { name: string; size: number; phone: string }) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [name, setName] = useState('');
  const [size, setSize] = useState(2);
  const [phone, setPhone] = useState('');
  const [problem, setProblem] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('add', 'add', async () => {
      setProblem('');
      try {
        await onAdd({ name: name.trim(), size, phone: phone.trim() });
      } catch (err) {
        setProblem(problemText(err));
      }
    });
  };
  return (
    <Modal title={t('Add to waiting list')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Problem>{problem}</Problem>
        <TextField label={t('Guest name')} value={name} onChange={setName} required maxLength={80} />
        <Stepper label={t('How many people?')} value={size} onChange={setSize} />
        <TextField label={t('Phone (optional)')} type="tel" value={phone} onChange={setPhone} />
        <p className="text-xs text-zinc-600">
          {t('The waiting time is worked out from how long guests stayed this week.')}
        </p>
        <Button type="submit" className="w-full" busy={is('add')} disabled={!name.trim()}>
          {t('Add to waiting list')}
        </Button>
      </form>
    </Modal>
  );
}
