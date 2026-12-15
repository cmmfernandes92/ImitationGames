import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { pineTrunk } from "./pine.ts";
import { emptyStrip, stripGeometry, type StripData } from "./strip.ts";

/** Options for `coniferShape`. Lengths in metres. */
export interface ConiferOptions {
  readonly seed?: number;
  readonly height?: number;
  readonly girth?: number;
  /** Crown start as a fraction of height, 0–1. */
  readonly crown?: number;
  /** Longest bough reach, metres. */
  readonly reach?: number;
  /** Vertical spacing between bough whorls, metres (`null` derives from height). */
  readonly whorl?: number | null;
  /** Boughs per whorl `[min, max]`. */
  readonly boughs?: readonly [number, number];
  /** Lower bough droop factor, 0–1. */
  readonly hang?: number;
  /** Crown irregularity (missing and uneven boughs), 0–1. */
  readonly ragged?: number;
}

/** Conifer trunk, crossed-spray bough geometry, and trunk centreline `(y) => [x, z]`. */
export interface ConiferResult {
  readonly trunk: THREE.BufferGeometry;
  readonly boughs: THREE.BufferGeometry;
  readonly centre: (y: number) => [number, number];
}

function spray(out: StripData, { at, turn, length, width, pitch, segments = 4, onEdge = false, fold = 0.05, ease = 1 }: {
  at: readonly [number, number, number]; turn: number; length: number; width: number; pitch: readonly [number, number];
  segments?: number; onEdge?: boolean; fold?: number; ease?: number;
}): void {
  const dx = Math.cos(turn), dz = Math.sin(turn), sx = -dz, sz = dx, base = out.position.length / 3;
  let reach = 0, y = 0;
  for (let s = 0; s <= segments; s++) {
    const t = s / segments, here = pitch[0] + (pitch[1] - pitch[0]) * Math.pow(t, ease);
    if (s > 0) {
      const mid = pitch[0] + (pitch[1] - pitch[0]) * Math.pow((s - 0.5) / segments, ease);
      reach += (Math.cos(mid) * length) / segments; y += (Math.sin(mid) * length) / segments;
    }
    const ux = -Math.sin(here) * dx, uy = Math.cos(here), uz = -Math.sin(here) * dz;
    const half = width * 0.5, px = at[0] + dx * reach, py = at[1] + y, pz = at[2] + dz * reach;
    for (const side of [-1, 1]) {
      if (onEdge) { out.position.push(px + ux * side * half, py + uy * side * half, pz + uz * side * half); out.normal.push(sx, 0, sz); }
      else { out.position.push(px + sx * side * half, py + fold * width, pz + sz * side * half); out.normal.push(ux, uy, uz); }
      out.uv.push(side < 0 ? 0 : 1, t);
      out.bend.push(t);
    }
    if (s > 0) { const a = base + (s - 1) * 2; out.index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
}

/** Conifer built from `pineTrunk` and whorls of flat + on-edge foliage sprays (`sprayTexture`). */
export function coniferShape({ seed = 1, height = 13, girth = 0.42, crown = 0.5, reach = 3, whorl = null, boughs = [5, 8], hang = 1, ragged = 0.5 }: ConiferOptions = {}): ConiferResult {
  const { trunk, centre } = pineTrunk({ seed, height, girth });
  const r = rng(seed * 467 + 29), out = emptyStrip();
  const from = height * crown, gap = whorl ?? 0.34 + height * 0.012;
  const bough = (y: number, t: number, long: number, turn: number): void => {
    const [cx, cz] = centre(y);
    const lift = -0.12 * hang + 0.85 * t * t + range(r, -0.1, 0.1), tip = lift - (0.55 * hang * (1 - t) + 0.12) + 0.25 * t;
    const spot = { at: [cx, y, cz] as const, turn, length: long, pitch: [lift, tip] as const, segments: long > 1.4 ? 4 : 3 };
    spray(out, { ...spot, width: Math.min(1.9, long * range(r, 0.58, 0.72)) });
    spray(out, { ...spot, width: Math.min(1.2, long * range(r, 0.4, 0.5)), onEdge: true });
  };
  for (let y = from; y < height * 0.965; y += gap * range(r, 0.8, 1.2)) {
    const t = (y - from) / (height - from), n = Math.round(range(r, boughs[0], boughs[1]) * (t > 0.8 ? 0.7 : 1)), spin = r() * 6.28;
    const longest = reach * Math.pow(1 - t, 0.72) * (0.55 + 0.45 * Math.min(1, t * 9)) + 0.35;
    for (let b = 0; b < n; b++) {
      if (r() < 0.16 * ragged) continue;
      bough(y + range(r, -0.14, 0.14), t, longest * range(r, 1 - 0.38 * ragged, 1.08), spin + (b / n) * 6.28 + range(r, -0.3, 0.3));
    }
  }
  for (let i = 0; i < 4 * ragged; i++) bough(from - range(r, 0.3, 0.2 * from + 0.4), 0, reach * range(r, 0.3, 0.55), r() * 6.28);
  const [tx, tz] = centre(height * 0.95);
  for (let b = 0; b < 3; b++) spray(out, { at: [tx, height * 0.95, tz], turn: b * 2.09 + 0.4, length: Math.min(1.2, 0.5 + height * 0.05), width: 0.5, pitch: [1.35, 1.2], segments: 2, onEdge: b === 0 });
  return { trunk, boughs: stripGeometry(out), centre };
}
