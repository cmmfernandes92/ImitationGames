// HG1-SLOT-1, HG1-SLOT-2: every hex is divided into 7 slots and 6 corners. Pure functions, no game state.
//
// A slot is a small flat-top hexagon a third of the hex's width. Slot 0 is the centre. Slots 1–6 are the
// ring: each touches the middle of one edge of the hex, so each faces one neighbouring hex. Ring slot 1 faces
// northeast and the numbers go anticlockwise: 2 north, 3 northwest, 4 southwest, 5 south, 6 southeast.
//
// The six corners are the rhombuses left over at the hex's vertices. They never hold an orb. Corner k lies
// between ring slots k and k + 1 (corner 6 lies between slots 6 and 1, due east).
//
// Seven slots cover 7/9 of the hex and the six corners the other 2/9.
//
// Offsets use the same axes as pixel() in board.ts: x to the east, y to the south, and `size` is the hex's
// circumradius (centre to vertex).
import { CORNUCOPIA, DIRS, pixel } from "./board.ts";

export type DirName = (typeof DIRS)[number]["name"];
export interface Point { x: number; y: number }

export const CENTRE = 0;
export const RING: readonly number[] = [1, 2, 3, 4, 5, 6];
export const SLOTS: readonly number[] = [CENTRE, ...RING];
export const CORNERS: readonly number[] = [1, 2, 3, 4, 5, 6];

/** The neighbouring hex each ring slot faces. */
export const SLOT_FACING: Record<number, DirName> = {
  1: "northeast", 2: "north", 3: "northwest", 4: "southwest", 5: "south", 6: "southeast",
};

/** A slot's circumradius: a third of the hex's. */
export const slotSize = (size: number): number => size / 3;

const polar = (deg: number, d: number): Point => {
  const a = (deg * Math.PI) / 180;
  return { x: d * Math.cos(a), y: -d * Math.sin(a) };
};
/** Compass-free angle of a ring slot's centre: 30° for slot 1, then 60° more each, anticlockwise from east. */
const ringAngle = (slot: number): number => 30 + 60 * (slot - 1);

/** Centre of a slot, relative to the centre of its hex. Ring slots sit at size / √3 from the centre. */
export function slotOffset(slot: number, size: number): Point {
  if (slot === CENTRE) return { x: 0, y: 0 };
  if (!RING.includes(slot)) throw new Error(`No slot ${slot}: slots are 0 (centre) and 1–6 (ring)`);
  return polar(ringAngle(slot), size / Math.sqrt(3));
}

/** Centre of a corner, relative to the centre of its hex: 5/6 of the way to the vertex. */
export function cornerOffset(corner: number, size: number): Point {
  if (!CORNERS.includes(corner)) throw new Error(`No corner ${corner}: corners are 1–6`);
  return polar(60 * corner, (size * 5) / 6);
}

/** The six vertices of a slot, relative to the centre of its hex. */
export function slotOutline(slot: number, size: number): Point[] {
  const c = slotOffset(slot, size);
  return Array.from({ length: 6 }, (_, i) => {
    const v = polar(60 * i, slotSize(size));
    return { x: c.x + v.x, y: c.y + v.y };
  });
}

/** The four vertices of a corner (a rhombus with sides of size / 3), relative to the centre of its hex. */
export function cornerOutline(corner: number, size: number): Point[] {
  const a = 60 * corner;
  const inner = polar(a, (size * 2) / 3), outer = polar(a, size);
  const side = (deg: number): Point => {
    const v = polar(deg, size / 3);
    return { x: outer.x - v.x, y: outer.y - v.y };
  };
  // from the hex's vertex, a third of the way along each of its two edges, and the point where three slots meet
  return [outer, side(a - 60), inner, side(a + 60)];
}

/** Where an orb in this slot of this hex stands on the board (same units as pixel()). */
export function slotPoint(hex: string, slot: number, size: number): Point {
  const h = pixel(hex, size), o = slotOffset(slot, size);
  return { x: h.x + o.x, y: h.y + o.y };
}

/** The ring slot of `hex` that faces `from` (the side an orb walks in from). Null if they are the same hex. */
export function slotFacing(hex: string, from: string): number | null {
  if (hex === from) return null;
  const a = pixel(hex, 1), b = pixel(from, 1);
  const deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
  return ((((Math.round((deg - 30) / 60) % 6) + 6) % 6) + 1);
}

/** Slots nobody can ever stand in: the Cornucopia fills the centre slot of its hex for good. */
export function blockedSlots(hex: string): number[] {
  return hex === CORNUCOPIA ? [CENTRE] : [];
}

/**
 * The slot a newcomer takes on a hex where `taken` slots are in use: the centre if it is free, otherwise the
 * ring. RULES-QUESTION Q56: on the ring it takes the slot facing the side it came from, or the nearest free
 * one to that; with no side (placed, not walked in), the lowest free number.
 */
export function pickSlot(taken: ReadonlySet<number>, facing: number | null = null): number {
  if (!taken.has(CENTRE)) return CENTRE;
  if (facing === null) {
    const free = RING.find((k) => !taken.has(k));
    if (free !== undefined) return free;
  } else {
    for (const step of [0, 1, -1, 2, -2, 3]) {
      const k = ((((facing - 1 + step) % 6) + 6) % 6) + 1;
      if (!taken.has(k)) return k;
    }
  }
  throw new Error("No free slot: a hex holds at most 7 orbs (6 at the Cornucopia)");
}

export interface Arrival {
  id: string;
  /** The hex it arrives on. */
  to: string;
  /** The hex it came from, or null if it is placed there (setup). */
  from: string | null;
}

/**
 * Slots for orbs arriving on hexes, all at once. `standing` lists the slots already in use on each hex by
 * orbs that are not moving (leave out anyone who moves away this step: its slot is free again).
 * RULES-QUESTION Q54: an orb that stays keeps its slot; nobody is reshuffled when the centre empties.
 * RULES-QUESTION Q55: orbs arriving on the same hex in the same step are placed in the order given
 * (the engine passes seat order), so the first of them gets the centre if it is free.
 */
export function placeArrivals(standing: Readonly<Record<string, readonly number[]>>, arrivals: readonly Arrival[]): Record<string, number> {
  const taken = new Map<string, Set<number>>();
  const at = (hex: string): Set<number> => {
    let set = taken.get(hex);
    if (!set) taken.set(hex, (set = new Set([...blockedSlots(hex), ...(standing[hex] ?? [])])));
    return set;
  };
  const out: Record<string, number> = {};
  for (const a of arrivals) {
    const slot = pickSlot(at(a.to), a.from === null ? null : slotFacing(a.to, a.from));
    at(a.to).add(slot);
    out[a.id] = slot;
  }
  return out;
}
