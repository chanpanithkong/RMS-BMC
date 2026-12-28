import type { DiningTable } from '../types/pos';

/**
 * The room as the back office draws it: places are percentages of an 840 × 520 plan,
 * and a table's size follows from its shape. Both apps read and save the same numbers.
 */
export const ROOM_WIDTH = 840;
export const ROOM_DEPTH = 520;
export const STEP = 10;
const EDGE = 40;
const GAP = 44;
const HEIGHT = 96;

export type Shape = 'square' | 'round' | 'rect';
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  shape: Shape;
}

const WIDTHS: Record<Shape, number> = { square: 112, round: 96, rect: 176 };

const clamp = (value: number, max: number) =>
  Math.max(0, Math.min(max, Math.round(value)));

export const moveTo = (p: Place, x: number, y: number): Place => ({
  ...p,
  x: clamp(x, ROOM_WIDTH - p.w),
  y: clamp(y, ROOM_DEPTH - p.h),
});

export const reshape = (p: Place, shape: Shape): Place =>
  moveTo({ ...p, shape, w: WIDTHS[shape] }, p.x, p.y);

export const touching = (a: Place, b: Place, gap = 0) =>
  a.x < b.x + b.w + gap &&
  b.x < a.x + a.w + gap &&
  a.y < b.y + b.h + gap &&
  b.y < a.y + a.h + gap;

/** Hundredths of a percent, the way the server keeps them. */
export const toPercent = (p: Place) => ({
  x: ((p.x / ROOM_WIDTH) * 100).toFixed(2),
  y: ((p.y / ROOM_DEPTH) * 100).toFixed(2),
});

export const isPlaced = (tb: DiningTable) =>
  tb.layoutX != null && tb.layoutY != null;

/** A place for every table: its own one, or the first free spot for tables nobody arranged yet. */
export function placeTables(tables: DiningTable[]): Record<string, Place> {
  const places: Record<string, Place> = {};
  const sized = (tb: DiningTable): Place => {
    const shape = tb.shape ?? 'square';
    return { x: EDGE, y: EDGE, w: WIDTHS[shape], h: HEIGHT, shape };
  };
  for (const tb of tables) {
    if (!isPlaced(tb)) continue;
    places[tb.id] = moveTo(
      sized(tb),
      (tb.layoutX! / 100) * ROOM_WIDTH,
      (tb.layoutY! / 100) * ROOM_DEPTH,
    );
  }
  for (const tb of tables) {
    if (isPlaced(tb)) continue;
    const spot = sized(tb);
    while (
      spot.y + spot.h < ROOM_DEPTH &&
      Object.values(places).some((p) => touching(spot, p, GAP))
    ) {
      spot.x += STEP;
      if (spot.x + spot.w + EDGE > ROOM_WIDTH) {
        spot.x = EDGE;
        spot.y += STEP;
      }
    }
    places[tb.id] = moveTo(spot, spot.x, spot.y);
  }
  return places;
}

/** How much of the plan to show: down to the lowest table. */
export const depthOf = (places: Place[]) =>
  Math.min(ROOM_DEPTH, Math.max(260, ...places.map((p) => p.y + p.h + 40)));

/** Where the chairs stand around a table. */
export function chairs(p: Place, seats: number): { x: number; y: number }[] {
  const n = Math.min(seats, 12);
  const out = 6;
  if (p.shape === 'round') {
    return Array.from({ length: n }, (_, i) => {
      const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
      return {
        x: p.x + p.w / 2 + Math.cos(angle) * (p.w / 2 + out),
        y: p.y + p.h / 2 + Math.sin(angle) * (p.h / 2 + out),
      };
    });
  }
  // The two long sides first; the short ones get a chair when there are enough guests
  const ends =
    p.shape === 'square' ? Math.min(2, Math.max(0, n - 2)) : n >= 6 ? 2 : 0;
  const first = Math.ceil((n - ends) / 2);
  const along = (count: number, y: number) =>
    Array.from({ length: count }, (_, i) => ({
      x: p.x + (p.w * (i + 1)) / (count + 1),
      y,
    }));
  const short = [
    { x: p.x - out, y: p.y + p.h / 2 },
    { x: p.x + p.w + out, y: p.y + p.h / 2 },
  ];
  return [
    ...along(first, p.y - out),
    ...along(n - ends - first, p.y + p.h + out),
    ...short.slice(0, ends),
  ];
}
