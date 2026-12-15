import { lerp, makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";
import {
  blockPoints, boxBlock, masonryGeometry, stood,
  type BlockCorners, type BoxBlockOptions, type MasonryBlock, type MasonryPainter, type MasonryPaintPoint, type Point3,
} from "./masonry-geometry.ts";
import {
  courseRuns, flagBlocks, flightBlocks, pillarBlocks, tumbledBlock,
  type FlagOptions, type FlightOptions, type PillarOptions, type TumbledOptions,
} from "./masonry-parts.ts";

/** Cut-stone masonry layout builders: ruined walls, arches, pillars, stairs, tumbled blocks, and flagstones. */
export {
  blockPoints, boxBlock, flagBlocks, flightBlocks, masonryGeometry, pillarBlocks, stood, tumbledBlock,
  type BlockCorners, type BoxBlockOptions, type FlagOptions, type FlightOptions, type MasonryBlock,
  type MasonryPainter, type MasonryPaintPoint, type PillarOptions, type Point3, type TumbledOptions,
};

/** Opening cut out of a masonry wall (window or doorway). */
export interface WallOpening {
  readonly s: readonly [number, number];
  readonly y: readonly [number, number];
  /** Lintel height above the opening, metres (0: none). */
  readonly lintel?: number;
  /** Lintel bearing on each side, metres. */
  readonly bear?: number;
  /** Whether to place a projecting sill slab underneath. */
  readonly sill?: boolean;
}

/** Options for `wallBlocks`. Lengths in metres. */
export interface WallOptions {
  readonly length: number;
  readonly thick?: number;
  readonly height?: (s: number) => number;
  readonly foot?: (s: number) => number;
  readonly from?: number;
  readonly course?: readonly [number, number];
  readonly long?: readonly [number, number];
  readonly openings?: readonly WallOpening[];
  readonly strings?: readonly number[];
  readonly seed?: number;
  readonly wear?: number;
  readonly cell?: number;
  readonly gap?: number;
  readonly proud?: number;
  readonly kind?: string;
  readonly over?: number;
  readonly ragged?: number | ((s: number) => number);
  readonly support?: number;
  readonly broken?: number;
  readonly shifted?: number;
  readonly bonded?: boolean | readonly [boolean, boolean];
}

/** Options for `archBlocks`. Lengths in metres. */
export interface ArchOptions {
  readonly span?: number;
  readonly pier?: number;
  readonly thick?: number;
  readonly spring?: number;
  readonly ring?: number;
  readonly voussoirs?: number;
  readonly attic?: number;
  readonly height?: (s: number) => number;
  readonly plinth?: number;
  readonly impost?: number;
  readonly from?: number;
  readonly course?: readonly [number, number];
  readonly long?: readonly [number, number];
  readonly seed?: number;
  readonly wear?: number;
  readonly cell?: number;
  readonly gap?: number;
}

/** Piecewise-linear broken wall top `(s) => h` with two-scale roughness and occasional chunks missing. */
export function ruinLine(points: readonly (readonly [number, number])[], { ragged = 0, bites = 0, seed = 1 }: { readonly ragged?: number; readonly bites?: number; readonly seed?: number } = {}): (s: number) => number {
  const N = makeNoise(seed + 911);
  return (s) => {
    const first = points[0] as readonly [number, number], last = points[points.length - 1] as readonly [number, number];
    let h = last[1];
    if (s <= first[0]) h = first[1];
    else for (let i = 1; i < points.length; i++) {
      const b = points[i] as readonly [number, number];
      if (s <= b[0]) { const a = points[i - 1] as readonly [number, number]; h = lerp(a[1], b[1], (s - a[0]) / Math.max(1e-6, b[0] - a[0])); break; }
    }
    const bite = bites ? bites * Math.max(0, N.noise(s * 0.8 + 11.3, seed * 0.71) - 0.3) * 1.5 : 0;
    return h + ragged * (N.fbm(s * 1.3 + 3, seed * 0.37, 2) + 0.55 * N.noise(s * 3.9 + 7, seed * 1.31)) - bite;
  };
}

/** Coursed running-bond stone wall in local `(s, y, t)` coordinates, with openings, string courses, and ruin decay. */
export function wallBlocks({
  length, thick = 0.7, height = () => 3, foot = () => -Infinity, from = 0, course = [0.4, 0.5], long = [0.7, 1.3],
  openings = [], strings = [], seed = 1, wear = 0.03, cell = 0.36, gap = 0.012, proud = 0.014, kind = "ashlar",
  over = 0.55, ragged = 0.85, support = 0.4, broken = 0.55, shifted = 0.3, bonded = false,
}: WallOptions): MasonryBlock[] {
  const r = rng(seed * 7919 + 31), blocks: MasonryBlock[] = [];
  const rag = typeof ragged === "function" ? ragged : () => ragged;
  const [bondA, bondB] = Array.isArray(bonded) ? bonded : [bonded, bonded];
  let most = -Infinity;
  for (let i = 0; i <= 40; i++) most = Math.max(most, height((length * i) / 40));
  most += Math.max(rag(0), rag(length / 2), rag(length)) * course[1];
  const rows: { y0: number; y1: number; string: boolean }[] = [], bands = [...strings].sort((a, b) => a - b);
  for (let y = from; y < most - 1e-4;) {
    const band = bands.length && (bands[0] as number) <= y + 0.05 ? bands.shift() : null;
    const h = band != null ? 0.2 : range(r, course[0], course[1]);
    rows.push({ y0: y, y1: y + h, string: band != null });
    y += h;
  }
  const edge = (y: number): number => rows.reduce((best, row) => (Math.abs(row.y0 - y) < Math.abs(best - y) ? row.y0 : Math.abs(row.y1 - y) < Math.abs(best - y) ? row.y1 : best), rows[0]?.y0 ?? y);
  const holes: { s: readonly [number, number]; y: readonly [number, number]; lintel?: boolean }[] = [];
  for (const o of openings) {
    const y0 = edge(o.y[0]), y1 = edge(o.y[1]);
    holes.push({ s: o.s, y: [y0, y1] });
    if (o.lintel) {
      const top = edge(y1 + o.lintel), bear = o.bear ?? 0.28, a = Math.max(0, o.s[0] - bear), b = Math.min(length, o.s[1] + bear);
      if (height((a + b) / 2) >= y1 + (top - y1) * over) {
        holes.push({ s: [a, b], y: [y1, top], lintel: true });
        blocks.push(boxBlock({ s: [a + gap, b - gap], y: [y1, top - gap * 0.5], t: [-thick / 2 - 0.02, thick / 2 + 0.02], wear: wear * 1.2, tone: range(r, -1, 1), kind, cell }));
      }
    }
    if (o.sill) blocks.push(boxBlock({ s: [o.s[0] - 0.12, o.s[1] + 0.12], y: [y0 - 0.14, y0], t: [-thick / 2 - 0.06, thick / 2 + 0.06], wear: wear * 1.3, tone: range(r, -1, 1), kind, cell, string: true }));
  }
  type Entry = { a: number; b: number; block: MasonryBlock | null };
  const covered = (a: number, b: number, course_: readonly Entry[], more: readonly (readonly [number, number])[] = []): number => {
    let sum = 0;
    for (const e of course_) sum += Math.max(0, Math.min(b, e.b) - Math.max(a, e.a));
    for (const [c, d] of more) sum += Math.max(0, Math.min(b, d) - Math.max(a, c));
    return Math.min(1, sum / Math.max(1e-6, b - a));
  };
  const laid: Entry[][] = [];
  for (const row of rows) {
    const out = row.string ? 0.055 : 0, here: Entry[] = [], below = laid[laid.length - 1] ?? null;
    const carried = holes.filter((h) => h.lintel && Math.abs(h.y[1] - row.y0) < 0.03).map((h) => h.s);
    for (const [a0, b0] of courseRuns(r, 0, length, row.string ? [long[1], long[1] * 1.5] : long)) {
      let pieces: [number, number][] = [[a0, b0]];
      for (const h of holes) {
        if (row.y0 > h.y[1] - 0.02 || row.y1 < h.y[0] + 0.02) continue;
        pieces = pieces.flatMap(([a, b]): [number, number][] => (b <= h.s[0] || a >= h.s[1] ? [[a, b]] : ([[a, Math.min(b, h.s[0])], [Math.max(a, h.s[1]), b]] as [number, number][]).filter(([c, d]) => d - c > 0.16)));
      }
      for (const [a, b] of pieces) {
        const mid = (a + b) / 2, h = row.y1 - row.y0;
        if (row.y1 <= foot(mid) - 0.02) { here.push({ a, b, block: null }); continue; }
        if (height(mid) + rag(mid) * h * (r() * 2 - 1) < row.y0 + h * over) continue;
        if (below && covered(a, b, below, carried) < support) continue;
        const ft = range(r, -proud, proud), bt = range(r, -proud, proud), sort = r();
        const block = boxBlock({
          s: [a + gap / 2, b - gap / 2], y: [row.y0, row.y1 - gap * 0.4], t: [-thick / 2 - out + ft, thick / 2 + out + bt],
          wear: wear * (sort < 0.13 ? range(r, 1.9, 2.8) : range(r, 0.7, 1.3)), spall: sort > 0.88 ? range(r, 0.025, 0.055) : 0, tone: range(r, -1, 1), kind, cell, string: row.string,
        });
        blocks.push(block);
        here.push({ a, b, block });
      }
    }
    laid.push(here);
  }
  laid.forEach((here, i) => {
    const above = (laid[i + 1] ?? []).filter((e) => e.block), row = rows[i] as { y0: number; y1: number; string: boolean }, h = row.y1 - row.y0;
    const lying = holes.filter((o) => o.lintel && Math.abs(o.y[0] - row.y1) < 0.03).map((o) => o.s);
    const beside = (s: number, self: Entry): boolean => here.some((e) => e !== self && e.block && s > e.a - 0.02 && s < e.b + 0.02) || holes.some((o) => o.lintel && s > o.s[0] && s < o.s[1] && row.y0 < o.y[1] - 0.02 && row.y1 > o.y[0] + 0.02);
    for (const e of here) {
      const B = e.block;
      if (!B || B.string) continue;
      const P = B.p, len = e.b - e.a, half = (e.a + e.b) / 2;
      B.loose = covered(e.a, e.b, above, lying) < 0.55;
      const bareA = covered(e.a, half, above, lying) < 0.3, bareB = covered(half, e.b, above, lying) < 0.3;
      const endA = !(bondA && e.a < 0.03) && !beside(e.a - 0.12, e), endB = !(bondB && e.b > length - 0.03) && !beside(e.b + 0.12, e);
      if (endA && len > 0.5 && rag(half) > 0) { const cut = r() * 0.28 * len, lean = range(r, -0.1, 0.1); P[0][0] += cut + lean; P[3][0] += cut + lean; P[4][0] += cut - lean; P[7][0] += cut - lean; }
      if (endB && len > 0.5 && rag(half) > 0) { const cut = r() * 0.28 * len, lean = range(r, -0.1, 0.1); P[1][0] -= cut + lean; P[2][0] -= cut + lean; P[5][0] -= cut - lean; P[6][0] -= cut - lean; }
      if (!B.loose) continue;
      B.wear *= range(r, 1.2, 2);
      if (bareA) { const d = r() * broken * h; P[4][1] -= d * range(r, 0.5, 1); P[7][1] -= d * range(r, 0.5, 1); }
      if (bareB) { const d = r() * broken * h; P[5][1] -= d * range(r, 0.5, 1); P[6][1] -= d * range(r, 0.5, 1); }
      if (r() < shifted && rag(half) > 0) {
        const turn = range(r, -0.09, 0.09), push = range(r, -0.05, 0.05), c = Math.cos(turn), sn = Math.sin(turn), sink = range(r, 0, 0.035), which = r() < 0.5;
        P.forEach((p, k) => { const ds = p[0] - half, dt = p[2]; p[0] = half + ds * c - dt * sn; p[2] = ds * sn + dt * c + push; if (k >= 4 && (k === 4 || k === 7) === which) p[1] -= sink; });
      }
    }
  });
  return blocks;
}

/** Round arch in local `(s, y, t)` coordinates: two piers, wedge voussoirs with keystone, and spandrel/attic courses. */
export function archBlocks({
  span = 3, pier = 0.9, thick = 0.9, spring = 3.4, ring = 0.5, voussoirs = 13, attic = 0.8, height = () => Infinity,
  plinth = 0.4, impost = 0.2, from = 0, course = [0.42, 0.52], long = [0.6, 1.1], seed = 1, wear = 0.035, cell = 0.36, gap = 0.012,
}: ArchOptions = {}): MasonryBlock[] {
  const r = rng(seed * 4483 + 17), blocks: MasonryBlock[] = [], R = span / 2, Ro = R + ring, W = R + pier, half = thick / 2;
  const tone = (): number => range(r, -1, 1);
  for (const side of [-1, 1]) {
    const inner = side * R, outer = side * W, [a, b] = side < 0 ? [outer, inner] : [inner, outer];
    let y = from;
    if (plinth) { blocks.push(boxBlock({ s: [a - 0.07, b + 0.07], y: [y, y + plinth], t: [-half - 0.07, half + 0.07], wear: wear * 1.4, tone: tone(), cell })); y += plinth; }
    for (let row = 0; y < spring - impost - 0.05; row++) {
      const h = Math.min(range(r, course[0], course[1]), spring - impost - y), y1 = y + (spring - impost - y - h < 0.2 ? spring - impost - y : h);
      const cut = pier > 0.85 && row % 2 ? [a + pier * range(r, 0.4, 0.6)] : [];
      const ends = [a, ...cut, b];
      for (let i = 0; i < ends.length - 1; i++) {
        const e0 = ends[i] as number, e1 = ends[i + 1] as number;
        if (height((e0 + e1) / 2) < (y + y1) / 2) continue;
        blocks.push(boxBlock({ s: [e0 + gap / 2, e1 - gap / 2], y: [y, y1 - gap * 0.4], t: [-half + range(r, -0.012, 0.012), half + range(r, -0.012, 0.012)], wear: wear * range(r, 0.8, 1.3), tone: tone(), cell }));
      }
      y = y1;
    }
    if (impost && height((a + b) / 2) >= spring) blocks.push(boxBlock({ s: [a - 0.06, b + 0.06], y: [spring - impost, spring], t: [-half - 0.06, half + 0.06], wear: wear * 1.2, tone: tone(), cell, string: true }));
  }
  const n = voussoirs | 1;
  for (let i = 0; i < n; i++) {
    const a0 = (Math.PI * i) / n + 0.006, a1 = (Math.PI * (i + 1)) / n - 0.006, key = i === (n - 1) / 2, ri = R - (key ? 0.05 : 0), ro = Ro + (key ? 0.1 : range(r, -0.02, 0.03));
    const mid = (a0 + a1) / 2;
    if (height(Math.cos(mid) * (R + ring / 2)) < spring + Math.sin(mid) * R) continue;
    const at = (a: number, rad: number, t: number): Point3 => [Math.cos(a) * rad, spring + Math.sin(a) * rad, t];
    const f = half + (key ? 0.05 : range(r, 0, 0.022));
    blocks.push({ p: [at(a0, ri, -f), at(a0, ro, -f), at(a0, ro, f), at(a0, ri, f), at(a1, ri, -f), at(a1, ro, -f), at(a1, ro, f), at(a1, ri, f)], wear: wear * range(r, 0.9, 1.4), tone: tone(), kind: "voussoir", cell });
  }
  const chord = (y: number): number => (y - spring >= Ro ? 0 : Math.sqrt(Ro * Ro - (y - spring) * (y - spring)));
  for (let y = spring; y < spring + Ro + attic - 0.05;) {
    const h = range(r, course[0], course[1]), y1 = Math.min(y + h, spring + Ro + attic), c0 = chord(y) + 0.015, c1 = chord(y1) + 0.015;
    const lay = (a: number, b: number, slantA?: number | null, slantB?: number | null): void => {
      const mid = (a + b) / 2, top = height(mid) + 0.7 * (y1 - y) * (r() * 2 - 1);
      if (top < y + (y1 - y) * 0.55) return;
      const loose = top < y1 + (y1 - y) * 0.55, f = half + range(r, -0.012, 0.012), g = half + range(r, -0.012, 0.012);
      const fallA = loose ? r() * 0.5 * (y1 - y) : 0, fallB = loose ? r() * 0.5 * (y1 - y) : 0;
      const a0 = slantA ?? a, a1 = slantA != null ? slantA + (slantA < 0 ? c0 - c1 : c1 - c0) : a, b0 = slantB ?? b, b1 = slantB != null ? slantB + (slantB < 0 ? c0 - c1 : c1 - c0) : b;
      blocks.push({
        p: [[a0 + gap / 2, y, -f], [b0 - gap / 2, y, -f], [b0 - gap / 2, y, g], [a0 + gap / 2, y, g], [a1 + gap / 2, y1 - gap * 0.4 - fallA, -f], [b1 - gap / 2, y1 - gap * 0.4 - fallB, -f], [b1 - gap / 2, y1 - gap * 0.4 - fallB * range(r, 0.5, 1), g], [a1 + gap / 2, y1 - gap * 0.4 - fallA * range(r, 0.5, 1), g]],
        wear: wear * (loose ? range(r, 1.2, 2.4) : range(r, 0.7, 1.3)), spall: r() > 0.9 ? range(r, 0.025, 0.05) : 0, tone: tone(), kind: "ashlar", loose, cell,
      });
    };
    if (c0 < 0.02) for (const [a, b] of courseRuns(r, -W, W, long)) lay(a, b);
    else {
      for (const side of [-1, 1]) {
        if (W - c0 < 0.12) continue;
        const runs = courseRuns(r, c0, W, long, 0);
        runs.forEach(([a, b], i) => { if (side > 0) lay(a, b, i === 0 ? c0 : null, null); else lay(-b, -a, null, i === 0 ? -c0 : null); });
      }
    }
    y = y1;
  }
  return blocks;
}
