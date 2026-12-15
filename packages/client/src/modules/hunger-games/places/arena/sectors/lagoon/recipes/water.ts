import type * as THREE from "three";
import type { HexLattice } from "../../../../../../../stage/kit/land/recipes/lattice.ts";
import { smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { waterGeometry } from "../../../../../../../stage/kit/land/recipes/water.ts";
import type { FrameHex } from "../../../../../board/recipes/sector-frame.ts";
import type { CauldronConfig } from "./config.ts";
import type { LagoonLand } from "./types.ts";

/**
 * Water surface and cascading sinter-riser geometry extraction for landmark lagoon hexes.
 */

/** Number of floats stored per lattice vertex in the lagoon sample buffer. */
export const SAMPLE_STRIDE = 14;

/** Built water and/or cascade geometries for one landmark hex. */
export interface HexWaterGeometries {
  readonly water: THREE.BufferGeometry | null;
  readonly falls: THREE.BufferGeometry | null;
}

/** Builds the lagoon water and cascading falls geometries for one landmark hex. */
export function buildHexWaterAndFallsGeometry(params: {
  readonly h: FrameHex;
  readonly lattice: HexLattice;
  readonly position: Float32Array;
  readonly normal: THREE.BufferAttribute;
  readonly pool: Int16Array;
  readonly level: Float32Array;
  readonly said: Float32Array;
  readonly boils: LagoonLand["boils"];
  readonly O: CauldronConfig;
  readonly N: Noise;
}): HexWaterGeometries {
  const { lattice, position, normal, pool, level, said, boils, O, N } = params;
  const W = O.level;
  const n = lattice.count;
  const Wt = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
  const seen = new Map<number, number>();
  const tri = lattice.triangles;
  const use = (i: number, body: number, lvl: number): number => {
    const key = body * n + i;
    let v = seen.get(key);
    if (v === undefined) {
      v = Wt.depth.length;
      seen.set(key, v);
      const y = position[i * 3 + 1] as number;
      const x = position[i * 3] as number;
      const z = position[i * 3 + 2] as number;
      const depth = pool[i] === body ? lvl - y : body === 0 && pool[i] === -1 ? lvl - y : Math.min(lvl - y, -0.03);
      let fx = 0;
      let fz = 0;
      let froth = 0;
      if (body === 0) {
        froth = 0.5 * (said[i * SAMPLE_STRIDE + 11] as number) * smooth(0.25, 0.6, depth);
        for (const b of boils) {
          const dx = x - b.x;
          const dz = z - b.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.05 && d < b.radius * 5) {
            const push = (0.3 * b.strength * smooth(b.radius * 5, b.radius, d)) / d;
            fx += dx * push;
            fz += dz * push;
          }
        }
      }
      Wt.position.push(x, lvl, z);
      Wt.depth.push(depth);
      Wt.flow.push(fx, fz);
      Wt.froth.push(froth);
    }
    return v;
  };
  const falling = (i: number): number => {
    const o = i * SAMPLE_STRIDE;
    const x = position[i * 3] as number;
    const y = position[i * 3 + 1] as number;
    const z = position[i * 3 + 2] as number;
    if ((said[o + 2] as number) < 1 || (said[o + 7] as number) <= 0.5 || ((said[o + 5] as number) <= 0 && (said[o + 4] as number) < 0.5) || y < W + 0.03) return 0;
    return smooth(O.falls.share[0], O.falls.share[1], N.fbm(x * 1.5 + 50, z * 1.5, 2)) * ((said[o + 5] as number) > 0 ? 1 : 0.6);
  };
  const fall = new Float32Array(n).fill(-1);
  const Ft = { position: [] as number[], depth: [] as number[], flow: [] as number[], froth: [] as number[], index: [] as number[] };
  const fallen = new Map<number, number>();
  const useFall = (i: number): number => {
    let v = fallen.get(i);
    if (v === undefined) {
      v = Ft.depth.length;
      fallen.set(i, v);
      const nx = normal.getX(i);
      const ny = normal.getY(i);
      const nz = normal.getZ(i);
      const run = Math.hypot(nx, nz) || 1;
      const fv = Math.max(0, fall[i] as number);
      Ft.position.push((position[i * 3] as number) + nx * 0.012, (position[i * 3 + 1] as number) + ny * 0.012, (position[i * 3 + 2] as number) + nz * 0.012);
      Ft.depth.push(O.falls.depth * fv);
      Ft.flow.push((nx / run) * O.falls.speed, (nz / run) * O.falls.speed);
      Ft.froth.push(O.falls.froth * fv);
    }
    return v;
  };
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] as number;
    const b = tri[t + 1] as number;
    const c = tri[t + 2] as number;
    for (const i of [a, b, c]) if ((fall[i] as number) < 0) fall[i] = falling(i);
    if (Math.max(fall[a] as number, fall[b] as number, fall[c] as number) > 0.12) Ft.index.push(useFall(a), useFall(b), useFall(c));
    let first = -1;
    let second = -1;
    for (let q = 0; q < 3; q++) {
      const i = tri[t + q] as number;
      const body = pool[i] as number;
      if (body < 0 || body === first || body === second || (level[i] as number) - (position[i * 3 + 1] as number) <= -0.01) continue;
      if (first < 0) first = body;
      else second = body;
      Wt.index.push(use(a, body, level[i] as number), use(b, body, level[i] as number), use(c, body, level[i] as number));
    }
  }
  return {
    water: Wt.index.length ? waterGeometry(Wt) : null,
    falls: Ft.index.length ? waterGeometry(Ft) : null,
  };
}
