/**
 * Sub-hex slot and corner geometry mirroring the engine's slot layout: 7 flat-top sub-hex slots (0 centre, 1–6 ring
 * going anticlockwise from northeast) and 6 corner rhombuses per hex. Points are `[x, z]` in ground metres (x east,
 * z south) relative to the hex centre, with `size` the hex circumradius.
 */

/** Compass direction name for one of the six hex steps. */
export type Direction = "north" | "northeast" | "southeast" | "south" | "southwest" | "northwest";

/** Radius in metres of the clear disc around each slot's centre where props make way for an orb. */
export const CLEAR = 0.9;

/** A 2D `[x, z]` point in ground metres relative to a hex centre. */
export type SlotPoint = readonly [number, number];

export type RingSlot = 1 | 2 | 3 | 4 | 5 | 6;
export type SlotIndex = 0 | RingSlot;
export type CornerIndex = 1 | 2 | 3 | 4 | 5 | 6;

export const CENTRE = 0 as const;
export const RING: readonly RingSlot[] = [1, 2, 3, 4, 5, 6];
export const SLOTS: readonly SlotIndex[] = [CENTRE, ...RING];
export const CORNERS: readonly CornerIndex[] = [1, 2, 3, 4, 5, 6];
export const SLOT_FACING: Readonly<Record<RingSlot, Direction>> = {
  1: "northeast",
  2: "north",
  3: "northwest",
  4: "southwest",
  5: "south",
  6: "southeast",
};

/** Point at distance `d` and angle `deg` anticlockwise from east (`+x`, north `-z`). */
const polar = (deg: number, d: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [d * Math.cos(a), -d * Math.sin(a)];
};

/** Circumradius of a slot sub-hex: one third of the hex's `size`. */
export const slotSize = (size: number): number => size / 3;

/** Bearing of a ring slot from the hex centre in degrees anticlockwise from east (30 for slot 1, +60 each). */
export const slotBearing = (slot: number): number => 30 + 60 * (slot - 1);

/** Centre `[x, z]` of slot `slot` (0 centre, 1–6 ring at `size / sqrt(3)`). */
export function slotOffset(slot: number, size: number): [number, number] {
  if (slot === CENTRE) return [0, 0];
  if (!RING.includes(slot as RingSlot)) throw new Error(`No slot ${slot}: slots are 0 (centre) and 1–6 (ring)`);
  return polar(slotBearing(slot), size / Math.sqrt(3));
}

/** Centre `[x, z]` of corner `corner` (1–6), 5/6 of the way toward the hex vertex. */
export function cornerOffset(corner: number, size: number): [number, number] {
  if (!CORNERS.includes(corner as CornerIndex)) throw new Error(`No corner ${corner}: corners are 1–6`);
  return polar(60 * corner, (size * 5) / 6);
}

/** Six vertices of the flat-top hex of circumradius `size`, starting due east and going anticlockwise. */
export const hexOutline = (size: number): [number, number][] => Array.from({ length: 6 }, (_, i) => polar(60 * i, size));

/** Signed distance in metres inside a flat-top hexagon of circumradius `size` (negative outside). */
export function hexInset(x: number, z: number, size: number): number {
  const across = 0.8660254037844386 * x;
  const along = 0.5 * z;
  return (size * Math.sqrt(3)) / 2 - Math.max(Math.abs(z), Math.abs(across + along), Math.abs(across - along));
}

/** Which slot or corner of a hex contains `(x, z)`, or `null` if outside. */
export function whereIs(x: number, z: number, size: number): { readonly slot: SlotIndex } | { readonly corner: CornerIndex } | null {
  if (hexInset(x, z, size) < 0) return null;
  for (const slot of SLOTS) {
    const [cx, cz] = slotOffset(slot, size);
    if (hexInset(x - cx, z - cz, slotSize(size)) >= 0) return { slot };
  }
  const k = ((Math.round((Math.atan2(-z, x) * 180) / Math.PI / 60) % 6) + 6) % 6;
  return { corner: (k === 0 ? 6 : k) as CornerIndex };
}

/** Six vertices of a slot sub-hex in hex-local `[x, z]` coordinates. */
export function slotOutline(slot: number, size: number): [number, number][] {
  const [cx, cz] = slotOffset(slot, size);
  return Array.from({ length: 6 }, (_, i) => {
    const [x, z] = polar(60 * i, slotSize(size));
    return [cx + x, cz + z];
  });
}

/** Four vertices of corner rhombus `corner` (1–6) in hex-local `[x, z]` coordinates. */
export function cornerOutline(corner: number, size: number): [number, number][] {
  const a = 60 * corner;
  const inner = polar(a, (size * 2) / 3);
  const outer = polar(a, size);
  const side = (deg: number): [number, number] => {
    const [x, z] = polar(deg, size / 3);
    return [outer[0] - x, outer[1] - z];
  };
  return [outer, side(a - 60), inner, side(a + 60)];
}

export interface SlotFit {
  /** Scale factor (1 unless `grow` is true). */
  readonly scale: number;
  /** Origin shift `[x, z]` from the slot centre in metres. */
  readonly shift: [number, number];
  /** Tightest clearance to the slot edge in metres (negative if it does not fit). */
  readonly slack: number;
}

/** Computes shift (and optional uniform `grow` scale) to fit a 2D `outline` inside a slot with `margin` metres clearance. */
export function fitInSlot(
  outline: readonly SlotPoint[],
  size: number,
  { margin = 0, grow = false }: { readonly margin?: number; readonly grow?: boolean } = {},
): SlotFit {
  const apothem = (slotSize(size) * Math.sqrt(3)) / 2 - margin;
  const ways = [30, 90, 150, 210, 270, 330].map((deg) => polar(deg, 1));
  const reach = ways.map(([nx, nz]) => Math.max(...outline.map(([x, z]) => x * nx + z * nz)));
  const worth = (sx: number, sz: number): number =>
    Math.min(...ways.map(([nx, nz], i) => {
      const room = apothem - (sx * nx + sz * nz);
      const r = reach[i] as number;
      return grow ? room / r : room - r;
    }));
  let at: [number, number] = [0, 0];
  let best = worth(0, 0);
  if (grow || best < 0) {
    for (let step = slotSize(size) / 4; step > 1e-5; ) {
      let moved = false;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const to: [number, number] = [at[0] + Math.cos(a) * step, at[1] + Math.sin(a) * step];
        const w = worth(to[0], to[1]);
        if (w > best + 1e-9) {
          at = to;
          best = w;
          moved = true;
        }
      }
      if (!moved) step /= 2;
    }
  }
  return grow ? { scale: best, shift: at, slack: 0 } : { scale: 1, shift: at, slack: best };
}
