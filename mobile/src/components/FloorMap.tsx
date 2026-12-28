'use client';

import {
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useI18n } from '../lib/i18n';
import {
  chairs,
  depthOf,
  moveTo,
  Place,
  placeTables,
  reshape,
  ROOM_DEPTH,
  ROOM_WIDTH,
  Shape,
  STEP,
  toPercent,
  touching,
} from '../lib/floorMap';
import { useBusy } from '../lib/useBusy';
import type { DiningTable } from '../types/pos';
import { Button, Choice, Modal, Problem } from './ui/kit';

/** A room seen from above, with chairs. The tables on top come from `children`. */
function Room({
  depth,
  tables,
  places,
  grid,
  children,
}: {
  depth: number;
  tables: DiningTable[];
  places: Record<string, Place>;
  grid?: boolean;
  children: ReactNode;
}) {
  return (
    // Phones scroll sideways, so the tables stay large enough to tap
    <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-2xs">
      <div
        className={`relative min-w-[680px] ${grid ? 'pos-room-grid' : ''}`}
        style={{ aspectRatio: `${ROOM_WIDTH} / ${depth}` }}
      >
        {tables.flatMap((tb) =>
          chairs(places[tb.id], tb.capacity).map((c, i) => (
            <span
              key={`${tb.id}-${i}`}
              aria-hidden="true"
              className="absolute w-[2.8%] aspect-square rounded-full bg-zinc-300 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${(c.x / ROOM_WIDTH) * 100}%`,
                top: `${(c.y / depth) * 100}%`,
              }}
            />
          )),
        )}
        {children}
      </div>
    </div>
  );
}

const spot = (p: Place, depth: number): CSSProperties => ({
  left: `${(p.x / ROOM_WIDTH) * 100}%`,
  top: `${(p.y / depth) * 100}%`,
  width: `${(p.w / ROOM_WIDTH) * 100}%`,
  height: `${(p.h / depth) * 100}%`,
  borderRadius: p.shape === 'round' ? '50%' : undefined,
});

/** One area with every table where it stands. */
export function FloorMap({
  tables,
  children,
}: {
  tables: DiningTable[];
  children: (table: DiningTable, style: CSSProperties) => ReactNode;
}) {
  const places = placeTables(tables);
  const depth = depthOf(Object.values(places));
  return (
    <Room depth={depth} tables={tables} places={places}>
      {tables.map((tb) => children(tb, spot(places[tb.id], depth)))}
    </Room>
  );
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

export interface TablePlacement {
  id: string;
  x: string;
  y: string;
  shape: Shape;
}

/** Drag the tables to where they stand in the room. */
export function ArrangeModal({
  area,
  tables,
  onSave,
  onClose,
}: {
  area: string;
  tables: DiningTable[];
  onSave: (places: TablePlacement[]) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { run, is } = useBusy();
  const [draft, setDraft] = useState(() => placeTables(tables));
  const [selected, setSelected] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const drag = useRef<{
    id: string;
    dx: number;
    dy: number;
    scale: number;
    left: number;
    top: number;
  } | null>(null);

  // Another device may add or remove a table meanwhile
  const free = placeTables(tables);
  const places = Object.fromEntries(
    tables.map((tb) => [tb.id, draft[tb.id] ?? free[tb.id]]),
  );
  const current = selected ? places[selected] : undefined;
  const label = tables.find((tb) => tb.id === selected)?.number;
  const onTop = new Set(
    tables
      .filter((a) =>
        tables.some(
          (b) => a.id !== b.id && touching(places[a.id], places[b.id]),
        ),
      )
      .map((tb) => tb.id),
  );

  const change = (id: string, place: Place) => {
    setDraft((d) => ({ ...d, [id]: place }));
    setChanged(true);
    setLeaving(false);
  };
  const leave = () => (changed && !leaving ? setLeaving(true) : onClose());
  const save = async () => {
    setError('');
    const moved = tables
      .map((tb) => ({
        tb,
        to: { id: tb.id, shape: places[tb.id].shape, ...toPercent(places[tb.id]) },
      }))
      .filter(
        ({ tb, to }) =>
          tb.layoutX == null ||
          tb.layoutY == null ||
          Math.abs(tb.layoutX - Number(to.x)) > 0.1 ||
          Math.abs(tb.layoutY - Number(to.y)) > 0.1 ||
          (tb.shape ?? 'square') !== to.shape,
      )
      .map(({ to }) => to);
    try {
      if (moved.length > 0) await onSave(moved);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('The map could not be saved.'),
      );
    }
  };

  return (
    <Modal
      wide
      title={t('Arrange tables · {area}', { area })}
      subtitle={t('Drag each table to where it stands in the room.')}
      onClose={leave}
      footer={
        <>
          <Button tone={leaving ? 'danger' : 'plain'} onClick={leave}>
            {t(leaving ? 'Leave without saving' : 'Cancel')}
          </Button>
          <Button
            busy={is('save')}
            disabled={onTop.size > 0}
            onClick={() => void run('save', 'save', save)}
          >
            {t('Save map')}
          </Button>
        </>
      }
    >
      <div className="max-w-[1100px] mx-auto space-y-3">
        <Problem>
          {error ||
            (leaving
              ? t('Your changes are not saved.')
              : onTop.size > 0
                ? t(
                    'Some tables are on top of each other. Move the red ones apart.',
                  )
                : '')}
        </Problem>
        <div className="min-h-[46px] flex items-center gap-3 flex-wrap">
          {selected && current ? (
            <>
              <strong className="text-lg">{label}</strong>
              <Choice<Shape>
                label={t('Shape')}
                value={current.shape}
                onChange={(shape) =>
                  shape !== current.shape &&
                  change(selected, reshape(current, shape))
                }
                options={[
                  { value: 'square', label: t('Square') },
                  { value: 'round', label: t('Round') },
                  { value: 'rect', label: t('Long') },
                ]}
              />
            </>
          ) : (
            <p className="text-sm text-zinc-600">
              {t('Tap a table to change its shape.')}
            </p>
          )}
        </div>
        <Room depth={ROOM_DEPTH} tables={tables} places={places} grid>
          {tables.map((tb) => (
            <button
              key={tb.id}
              type="button"
              aria-pressed={tb.id === selected}
              aria-label={`${tb.number}, ${t('{count} seats', { count: tb.capacity })}`}
              style={spot(places[tb.id], ROOM_DEPTH)}
              className={`absolute touch-none select-none cursor-grab active:cursor-grabbing rounded-2xl border-2 flex flex-col items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-800 ${
                onTop.has(tb.id)
                  ? 'border-red-500 bg-red-50 text-red-900'
                  : tb.id === selected
                    ? 'border-brand-800 bg-brand-50 text-brand-950'
                    : 'border-zinc-400 bg-white text-zinc-900'
              }`}
              onClick={() => setSelected(tb.id)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setSelected(tb.id);
                const room =
                  e.currentTarget.parentElement!.getBoundingClientRect();
                const scale = ROOM_WIDTH / room.width;
                drag.current = {
                  id: tb.id,
                  scale,
                  left: room.left,
                  top: room.top,
                  dx: (e.clientX - room.left) * scale - places[tb.id].x,
                  dy: (e.clientY - room.top) * scale - places[tb.id].y,
                };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (d?.id !== tb.id) return;
                const snap = (v: number) => Math.round(v / STEP) * STEP;
                const to = moveTo(
                  places[tb.id],
                  snap((e.clientX - d.left) * d.scale - d.dx),
                  snap((e.clientY - d.top) * d.scale - d.dy),
                );
                if (to.x !== places[tb.id].x || to.y !== places[tb.id].y) {
                  change(tb.id, to);
                }
              }}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              onKeyDown={(e) => {
                const by = ARROWS[e.key];
                if (!by) return;
                e.preventDefault();
                setSelected(tb.id);
                change(
                  tb.id,
                  moveTo(
                    places[tb.id],
                    places[tb.id].x + by[0],
                    places[tb.id].y + by[1],
                  ),
                );
              }}
            >
              <span className="text-xl font-bold leading-none">
                {tb.number}
              </span>
              <span className="mt-1 text-xs text-zinc-500">
                {t('{count} seats', { count: tb.capacity })}
              </span>
            </button>
          ))}
        </Room>
      </div>
    </Modal>
  );
}
