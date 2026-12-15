import { lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { LandPod, LandRound, LandSlot, NearLines, PondLie } from "./land-spec.ts";

/**
 * Spatial-hashed inverse-distance elevation field for the terraced banks and rim wall around the pond.
 */

interface RiseSite {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly u: number;
}

/** Builds the bank and terrace elevation sampler and clamps landmark slot/pod heights against the rim wall. */
export function makeRiseField(
  frame: SectorFrame,
  O: PondLie,
  N: ReturnType<typeof makeNoise>,
  clear: number,
  slots: readonly LandSlot[],
  pods: readonly LandPod[],
  rounds: readonly LandRound[],
  near: NearLines,
  lines: (x: number, z: number) => void,
): (x: number, z: number) => number {
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN } = frame.edges;
  const Q = O.rise;
  const sites: RiseSite[] = [];
  for (const s of slots) {
    const most = 0.85 * O.wall.steep * Math.max(0, away(RIM, s.x, s.z) - clear - O.wall.sill);
    if (s.rise > most) {
      s.cut = s.rise;
      s.rise = Math.max(0, most);
    }
    sites.push({ x: s.x, z: s.z, r: clear + 0.08, u: s.rise });
  }
  for (const p of Q.pins) {
    const [x, z] = point(p.at);
    sites.push({ x, z, r: p.radius ?? 0.4, u: p.rise });
  }
  for (const c of rounds) sites.push({ x: c.x, z: c.z, r: c.r * Q.pool, u: 0 });
  for (const seg of [...OPEN, ...FOREIGN]) for (let t = 0.1; t < 1; t += 0.2) sites.push({ x: lerp(seg[0], seg[2], t), z: lerp(seg[1], seg[3], t), r: 0.3, u: 0 });
  const banked = (x: number, z: number): number =>
    Math.max(0.2, lerp(lerp(Q.bank.west, Q.bank.axis, smooth(-9.5, -5.5, x)), Q.bank.east, smooth(5.5, 9.5, x)) * (1 + 0.35 * N.fbm(x * 0.4 + 60, z * 0.4, 2)));
  for (const seg of RIM) {
    const len = Math.hypot(seg[2] - seg[0], seg[3] - seg[1]);
    const n = Math.max(2, Math.round(len / Q.bank.every));
    let nx = -(seg[3] - seg[1]) / len;
    let nz = (seg[2] - seg[0]) / len;
    if (!hexAt((seg[0] + seg[2]) / 2 + nx * 0.5, (seg[1] + seg[3]) / 2 + nz * 0.5)) {
      nx = -nx;
      nz = -nz;
    }
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = lerp(seg[0], seg[2], t) + nx * Q.bank.inset;
      const z = lerp(seg[1], seg[3], t) + nz * Q.bank.inset;
      if (slots.some((s) => Math.hypot(x - s.x, z - s.z) < clear + 0.45) || pods.some((p) => Math.hypot(x - p.x, z - p.z) < 0.8) || away(FOREIGN, x, z) < 2.4) continue;
      sites.push({ x, z, r: 0.3, u: banked(x, z) });
    }
  }
  const relief = { u: 0, off: Infinity };
  const FAR = 5.5;
  const CELL = 2.75;
  const bins = new Map<string, RiseSite[]>();
  const bin = (x: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  const none: RiseSite[] = [];
  const binned = (): void => {
    bins.clear();
    for (const s of sites) {
      const reach = s.r + FAR;
      for (let i = Math.floor((s.x - reach) / CELL); i <= Math.floor((s.x + reach) / CELL); i++) {
        for (let j = Math.floor((s.z - reach) / CELL); j <= Math.floor((s.z + reach) / CELL); j++) {
          const key = `${i},${j}`;
          let list = bins.get(key);
          if (!list) {
            list = [];
            bins.set(key, list);
          }
          list.push(s);
        }
      }
    }
  };
  const joined = (x: number, z: number): { u: number; off: number } => {
    let sw = 0;
    let su = 0;
    let off = Infinity;
    for (const s of bins.get(bin(x, z)) ?? none) {
      const d = Math.hypot(x - s.x, z - s.z) - s.r;
      if (d <= 1e-3) {
        relief.u = s.u;
        relief.off = 0;
        return relief;
      }
      if (d >= FAR) continue;
      const fade = 1 - d / FAR;
      const w = (fade * fade) / (Q.power === 2.5 ? d * d * Math.sqrt(d) : Math.pow(d, Q.power));
      sw += w;
      su += w * s.u;
      if (d < off) off = d;
    }
    relief.u = sw > 0 ? su / sw : 0;
    relief.off = off;
    return relief;
  };
  binned();
  for (const p of pods) {
    const rim = away(RIM, p.x, p.z);
    const most = 0.85 * O.wall.steep * Math.max(0, rim - 0.45 - O.wall.sill);
    const u = rim < 1.6 && away(FOREIGN, p.x, p.z) > 2.4 ? banked(p.x, p.z) : joined(p.x, p.z).u;
    p.rise = Math.min(u, most);
  }
  for (const p of pods) sites.unshift({ x: p.x, z: p.z, r: 0.42, u: p.rise });
  binned();
  return (x: number, z: number): number => {
    lines(x, z);
    const j = joined(x, z);
    let u = j.u;
    if (j.off > 0) u *= 1 + (Q.ragged[0] * N.fbm(x * 0.7 + 3, z * 0.7, 2) + Q.ragged[1] * N.fbm(x * 2.3, z * 2.3 + 7, 2)) * smooth(0, 0.5, j.off) * 2;
    u = Math.min(u, O.wall.steep * Math.max(0, near.rim - O.wall.sill) * (1 + O.wall.ragged * N.fbm(x * 0.6 + 70, z * 0.6, 2)));
    return Math.max(0, u) * smooth(0.15, 1.3, near.open) * smooth(0.3, 2.2, near.foreign);
  };
}
