import * as THREE from "three";
import type { PaintOut, PaintPoint } from "../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type Noise } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { waterGeometry } from "../../../../../../stage/kit/land/recipes/water.ts";
import { hexInset } from "../../../../board/recipes/slots.ts";
import { DESIGN, type ForestBiomeOptions } from "./recipes/config.ts";

/** Ground elevation, brook profile, surface paint, and brook ribbon geometry for the single-hex forest biome. */

export interface ForestTerrain {
  readonly count: number;
  readonly lip: number;
  readonly pts: readonly THREE.Vector3[];
  readonly falls: readonly number[];
  readonly surf: Float32Array;
  readonly wide: Float32Array;
  readonly speed: Float32Array;
  readonly froth: Float32Array;
  brookAt(x: number, z: number): { d: number; i: number };
  height(x: number, z: number): number;
  bareAt(x: number, z: number): number;
  lush(x: number, z: number): number;
  dry(x: number, z: number, clear?: number): boolean;
  paint(out: PaintOut, pt: Readonly<PaintPoint>): void;
}

/** Computes the ground heightfield, stepped brook profile, and terrain vertex paint callback. */
export function buildForestTerrain(O: ForestBiomeOptions, N: Noise): ForestTerrain {
  const S = DESIGN;
  const C = O.colors;
  const B = O.brook;

  const lie = (x: number, z: number): number => {
    const R = O.rise;
    let h = 0.07 + R.height * Math.exp(-((x - R.at[0]) ** 2 + (z - R.at[1]) ** 2) / (2 * R.spread * R.spread)) + 0.16 * N.fbm(x * 0.28, z * 0.28, 3) + 0.035 * N.fbm(x * 1.4, z * 1.4, 2);
    for (const p of O.pines) h += 0.13 * Math.exp(-((x - p.at[0]) ** 2 + (z - p.at[1]) ** 2) / 0.6);
    return h;
  };

  const curve = new THREE.CatmullRomCurve3(B.path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const count = Math.ceil(curve.getLength() / 0.08);
  const stride = curve.getLength() / count;
  const pts = curve.getSpacedPoints(count);
  const falls = B.falls.map((f) => Math.round(f * count));
  const ends = [...falls, count];
  const ground = pts.map((p) => lie(p.x, p.z) - 0.1);
  for (let i = 1; i <= count; i++) ground[i] = Math.min(ground[i] as number, ground[i - 1] as number);
  const levels: number[] = [];
  ends.forEach((e, j) => {
    levels.push(Math.min(j === ends.length - 1 ? B.out : (ground[e] as number), j ? (levels[j - 1] as number) - 0.06 : Infinity));
  });
  const surf = new Float32Array(count + 1);
  const wide = new Float32Array(count + 1);
  const speed = new Float32Array(count + 1).fill(0.35);
  const froth = new Float32Array(count + 1);
  const lip = Math.max(2, Math.round(0.17 / stride));
  for (let i = 0, j = 0; i <= count; i++) {
    while (i > (ends[j] as number)) j++;
    const from = j ? (ends[j - 1] as number) : 0;
    const u = (i - from) / Math.max(1, (ends[j] as number) - from);
    surf[i] = levels[j] as number;
    wide[i] = B.width * (0.7 + 0.65 * Math.sin(Math.PI * u)) * (0.8 + (0.5 * i) / count) * smooth(-2, 7, i);
  }
  falls.forEach((f, j) => {
    for (let i = Math.max(0, f - lip); i <= Math.min(count, f + lip * 8); i++) {
      if (i <= f + lip) {
        surf[i] = lerp(levels[j] as number, levels[j + 1] as number, smooth(f - lip, f + lip, i));
        speed[i] = 1.4;
      }
      froth[i] = Math.max(
        froth[i] as number,
        i <= f + lip ? 0.9 * Math.exp(-(((i - f) / (lip * 0.7)) ** 2)) : 0.55 * Math.exp(-((i - f - lip) * stride) / 0.14),
      );
    }
  });
  const near = { d: 0, i: 0 };
  const brookAt = (x: number, z: number): typeof near => {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i <= count; i++) {
      const p = pts[i] as THREE.Vector3;
      const dx = x - p.x;
      const dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; at = i; }
    }
    near.d = Math.sqrt(best);
    near.i = at;
    return near;
  };

  const height = (x: number, z: number): number => {
    const b = brookAt(x, z);
    const half = (wide[b.i] as number) / 2;
    const level = surf[b.i] as number;
    const pin = smooth(0, 1.3, hexInset(x, z, S));
    let h = lie(x, z) * pin;
    let channel = 0;
    if (b.d < half + 1.4) {
      const bank = lerp(Math.max(h, level + 0.07), h, smooth(half + 0.4, half + 1.4, b.d));
      const bed = level - 0.03 - 0.15 * Math.max(0, 1 - (b.d / half) ** 2);
      channel = smooth(half + 0.4, half - 0.08, b.d);
      h = lerp(bank, bed, channel);
    }
    return h < 0 ? h * Math.max(pin, channel) : h;
  };
  const bareAt = (x: number, z: number): number => Math.exp(-((x - O.clearing.at[0]) ** 2 + (z - O.clearing.at[1]) ** 2) / (2 * O.clearing.spread ** 2));
  const lush = (x: number, z: number): number => clamp01((0.62 + 1.5 * N.fbm(x * 0.7, z * 0.7, 3) + 0.5 * N.fbm(x * 2.1 + 5, z * 2.1, 2)) * (1 - 0.92 * bareAt(x, z)));
  const dry = (x: number, z: number, clear = 0.25): boolean => {
    const b = brookAt(x, z);
    return hexInset(x, z, S) > 0.3 && b.d > (wide[b.i] as number) / 2 + clear;
  };

  const paint = (out: PaintOut, { x, z, up, inset }: Readonly<PaintPoint>): void => {
    const settled = smooth(0, 1.1, inset);
    const b = brookAt(x, z);
    const half = (wide[b.i] as number) / 2;
    const n = N.fbm(x * 0.7, z * 0.7, 3);
    const fine = N.fbm(x * 2.8 + 3, z * 2.8, 2);
    const wet = smooth(half + 0.45, half - 0.1, b.d);
    const bank = Math.exp(-(((b.d - half - 0.35) / 0.4) ** 2));
    blend(out.base, C.humus, C.earth, clamp01(bareAt(x, z) * 1.15 + 0.2 * n));
    blend(out.base, out.base, C.bed, wet);
    blend(out.base, C.earth, out.base, settled);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.25 * n * settled);
    blend(out.over, C.moss, C.mossLit, clamp01(0.5 + 0.9 * N.fbm(x * 0.45 + 8, z * 0.45, 2)));
    blend(out.over, out.over, C.mossDry, 0.7 * smooth(0.1, 0.5, N.fbm(x * 1.1 + 21, z * 1.1, 3)));
    out.mix = clamp01(lush(x, z) + 0.3 * fine * (1 - bareAt(x, z)) + 0.6 * bank) * (1 - wet) * settled * smooth(0.3, 0.6, up);
  };

  return { count, lip, pts, falls, surf, wide, speed, froth, brookAt, height, bareAt, lush, dry, paint };
}

/** Builds the brook ribbon geometry clipped to the hex and returns the last in-hex sample index. */
export function buildBrookGeometry(terrain: ForestTerrain): { geometry: THREE.BufferGeometry; last: number } {
  const S = DESIGN;
  const { count, pts, surf, wide, speed, froth } = terrain;
  const W: { position: number[]; depth: number[]; flow: number[]; froth: number[]; index: number[] } = {
    position: [], depth: [], flow: [], froth: [], index: [],
  };
  let last = 0;
  for (let i = 0; i <= count && hexInset((pts[i] as THREE.Vector3).x, (pts[i] as THREE.Vector3).z, S) > 0; i++) {
    const a = pts[Math.max(0, i - 1)] as THREE.Vector3;
    const b = pts[Math.min(count, i + 1)] as THREE.Vector3;
    const pi = pts[i] as THREE.Vector3;
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz);
    const half = (wide[i] as number) / 2 + 0.14;
    const dx = tx / len;
    const dz = tz / len;
    for (const side of [-1, 0, 1]) {
      W.position.push(pi.x - dz * half * side, surf[i] as number, pi.z + dx * half * side);
      W.depth.push(side ? -0.03 : 0.16 * Math.min(1, hexInset(pi.x, pi.z, S) / 0.6));
      W.flow.push(dx * (speed[i] as number), dz * (speed[i] as number));
      W.froth.push(froth[i] as number);
    }
    if (i > 0) {
      const q = (i - 1) * 3;
      W.index.push(q, q + 1, q + 3, q + 1, q + 4, q + 3, q + 1, q + 2, q + 4, q + 2, q + 5, q + 4);
    }
    last = i;
  }
  return { geometry: waterGeometry(W), last };
}
