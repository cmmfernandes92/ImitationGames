import * as THREE from "three";
import { lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { waterGeometry } from "../../../../../../../stage/kit/land/recipes/water.ts";
import { packGeometry, type BakedMeshData } from "../../recipes/meshes.ts";
import type { ForestMaterialKey, WoodConfig } from "./config.ts";
import type { ForestFrame, LocalHex } from "./layout.ts";

/** Cascading landmark brook spline, waterfall steps, pool profile, and per-hex baked water ribbons. */

export interface ForestBrook {
  readonly count: number;
  readonly lip: number;
  readonly pts: readonly THREE.Vector3[];
  readonly prof: Float32Array;
  readonly falls: readonly number[];
  readonly surf: Float32Array;
  readonly wide: Float32Array;
  readonly speed: Float32Array;
  readonly froth: Float32Array;
  brookAt(x: number, z: number): { d: number; i: number };
  dry(x: number, z: number, gap?: number): boolean;
  beside(i: number, off: number, back?: number): [number, number];
}

/** Builds the forest sector brook curve, stepped water surface, flow speeds, froth, and proximity queries. */
export function buildForestBrook(O: WoodConfig, N: Noise): ForestBrook {
  const B = O.brook;
  const curve = new THREE.CatmullRomCurve3(B.path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const count = Math.ceil(curve.getLength() / 0.08);
  const stride = curve.getLength() / count;
  const pts = curve.getSpacedPoints(count);
  const knots = B.path.map(([x, z]) => {
    let at = 0;
    let least = Infinity;
    pts.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < least) {
        least = d;
        at = i;
      }
    });
    return at;
  });
  const prof = new Float32Array(count + 1);
  for (let j = 0; j < knots.length - 1; j++) {
    const k0 = knots[j] as number;
    const k1 = knots[j + 1] as number;
    const p0 = B.path[j] as [number, number, number];
    const p1 = B.path[j + 1] as [number, number, number];
    for (let i = k0; i <= k1; i++) prof[i] = lerp(p0[2], p1[2], (i - k0) / Math.max(1, k1 - k0));
  }
  const falls: number[] = [];
  for (let j = 0; j < knots.length - 2; j++) {
    const p0 = B.path[j] as [number, number, number];
    const p1 = B.path[j + 1] as [number, number, number];
    if (p0[2] - p1[2] > 0.07) falls.push(Math.round(lerp(knots[j] as number, knots[j + 1] as number, j === 0 ? 0.8 : 0.55)));
  }
  const ends = [...falls, count];
  const levels = ends.map((e) => (prof[e] as number) - B.cut);
  const poolAt = count - Math.round(B.pool / stride);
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
    const stream = i > poolAt ? 0 : B.width * (0.7 + 0.65 * Math.sin(Math.PI * u)) * (0.75 + (0.5 * i) / count) * smooth(-2, 7, i);
    wide[i] = Math.max(stream, 2 * Math.sqrt(Math.max(0, B.pool ** 2 - ((i - poolAt) * stride) ** 2)) * (1 + 0.2 * N.fbm(i * 0.09, 7.7, 2)));
    if (i > poolAt - B.pool / stride) speed[i] = 0.06;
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
  const box = pts.reduce<[number, number, number, number]>(
    (b, p) => [Math.min(b[0], p.x), Math.max(b[1], p.x), Math.min(b[2], p.z), Math.max(b[3], p.z)],
    [Infinity, -Infinity, Infinity, -Infinity],
  );
  const near = { d: Infinity, i: 0 };
  const brookAt = (x: number, z: number): { d: number; i: number } => {
    near.d = Infinity;
    near.i = 0;
    const margin = B.dell[1] + 0.6;
    if (x < box[0] - margin || x > box[1] + margin || z < box[2] - margin || z > box[3] + margin) return near;
    let best = Infinity;
    let at = 0;
    for (let i = 0; i <= count; i++) {
      const p = pts[i] as THREE.Vector3;
      const dx = x - p.x;
      const dz = z - p.z;
      const d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        at = i;
      }
    }
    near.d = Math.sqrt(best);
    near.i = at;
    return near;
  };
  const dry = (x: number, z: number, gap = 0.25): boolean => {
    const b = brookAt(x, z);
    return b.d > (wide[b.i] as number) / 2 + gap;
  };
  const beside = (i: number, off: number, back = 0): [number, number] => {
    const a = pts[Math.max(0, i - 1)] as THREE.Vector3;
    const b = pts[Math.min(count, i + 1)] as THREE.Vector3;
    const cur = pts[i] as THREE.Vector3;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return [cur.x - ((b.z - a.z) / len) * off - ((b.x - a.x) / len) * back, cur.z + ((b.x - a.x) / len) * off - ((b.z - a.z) / len) * back];
  };

  return { count, lip, pts, prof, falls, surf, wide, speed, froth, brookAt, dry, beside };
}

/** Splits the brook ribbon across the hexes it crosses and pushes each baked water mesh into `meshes`. */
export function buildBrookMeshes(
  brook: ForestBrook,
  layout: ForestFrame,
  meshes: BakedMeshData<ForestMaterialKey>[],
): void {
  const { count, pts, surf, wide, speed, froth } = brook;
  const ACROSS = [-1, -0.5, 0, 0.5, 1];
  const runs: [LocalHex, number, number][] = [];
  for (let i = 0; i <= count; i++) {
    if ((wide[i] as number) < 0.02) continue;
    const p = pts[i] as THREE.Vector3;
    const h = layout.hexAt(p.x, p.z) as LocalHex;
    const run = runs[runs.length - 1];
    if (run && run[0] === h) run[2] = i;
    else runs.push([h, run ? i - 1 : i, i]);
  }
  for (const [h, first, last] of runs) {
    const W = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
    for (let i = first; i <= last; i++) {
      const a = pts[Math.max(0, i - 1)] as THREE.Vector3;
      const b = pts[Math.min(count, i + 1)] as THREE.Vector3;
      const cur = pts[i] as THREE.Vector3;
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const len = Math.hypot(tx, tz);
      const half = (wide[i] as number) / 2 + 0.14;
      const dx = tx / len;
      const dz = tz / len;
      const deepest = lerp(0.16, 0.1, smooth(0.5, 1.1, (wide[i] as number) / 2));
      for (const side of ACROSS) {
        W.position.push(cur.x - dz * half * side, surf[i] as number, cur.z + dx * half * side);
        W.depth.push(lerp(deepest, -0.03, side * side));
        W.flow.push(dx * (speed[i] as number), dz * (speed[i] as number));
        W.froth.push(froth[i] as number);
      }
      if (i > first) {
        const q = (i - first - 1) * 5;
        for (let s = 0; s < 4; s++) W.index.push(q + s, q + s + 1, q + s + 5, q + s + 1, q + s + 6, q + s + 5);
      }
    }
    const geometry = waterGeometry(W);
    meshes.push({
      hex: h.key,
      layer: "ground",
      group: null,
      slot: null,
      material: "water",
      name: `forest-brook ${h.key}`,
      castShadow: false,
      receiveShadow: true,
      renderOrder: 1,
      ...packGeometry(geometry),
    });
  }
}
