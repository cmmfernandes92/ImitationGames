import { lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FramePod, FrameSpot, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { LagoonLie } from "./types.ts";

/**
 * Sinter terrace control-site placement, spatial binning, and elevation interpolation for the lagoon sector.
 */

/** Mutable landmark slot record adjusted against the rim wall height limit. */
export interface SinterSlot extends FrameSpot {
  step: number;
  wet: number;
  cut: number | undefined;
}

/** Mutable landmark pod record carrying its assigned terrace step. */
export interface SinterPod extends FramePod {
  step: number;
}

/** Placed lagoon pool circle used as a zero-height sinter anchor. */
export interface PlacedRound {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly wet: number;
}

/** Placed terraced hot spring anchor. */
export interface PlacedSpring {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly step: number;
}

/** Shared edge-distance scratchpad updated before evaluating sinter height. */
export interface EdgeScratch {
  open: number;
  foreign: number;
  rim: number;
}

/** Evaluated sinter height and wetness field. */
export interface LagoonSinter {
  sinter(x: number, z: number): number;
  readonly made: { u: number; wet: number };
}

interface SinterSite {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly u: number;
  readonly wet: number;
}

/** Builds the binned sinter terrace interpolation field and clamps slot/pod steps against the rim wall. */
export function makeLagoonSinter(params: {
  readonly frame: SectorFrame;
  readonly O: LagoonLie;
  readonly N: Noise;
  readonly clear: number;
  readonly slots: readonly SinterSlot[];
  readonly pods: readonly SinterPod[];
  readonly springs: readonly PlacedSpring[];
  readonly rounds: readonly PlacedRound[];
  readonly near: EdgeScratch;
  readonly lines: (x: number, z: number) => void;
}): LagoonSinter {
  const { frame, O, N, clear, slots, pods, springs, rounds, near, lines } = params;
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN } = frame.edges;
  const STEP = O.step;
  const Q = O.sinter;
  const high = (step: number): number => (step >= 1 ? (step + 0.5) * STEP : 0);

  const sites: SinterSite[] = [];
  for (const s of slots) {
    const most = Math.floor((0.85 * O.wall.steep * Math.max(0, away(RIM, s.x, s.z) - clear - O.wall.sill)) / STEP - 0.5);
    if (s.step > most) {
      s.cut = s.step;
      s.step = Math.max(0, most);
    }
    sites.push({ x: s.x, z: s.z, r: clear + 0.08, u: high(s.step), wet: s.wet });
  }
  for (const s of springs) sites.push({ x: s.x, z: s.z, r: s.radius + 0.3, u: high(s.step), wet: 1 });
  for (const p of Q.pins) {
    const [x, z] = point(p.at);
    sites.push({ x, z, r: p.radius ?? 0.4, u: high(p.step), wet: p.wet ?? 0 });
  }
  for (const c of rounds) sites.push({ x: c.x, z: c.z, r: c.r * Q.lagoon, u: 0, wet: c.wet });
  for (const seg of [...OPEN, ...FOREIGN]) for (let t = 0.1; t < 1; t += 0.2) sites.push({ x: lerp(seg[0], seg[2], t), z: lerp(seg[1], seg[3], t), r: 0.3, u: 0, wet: 0 });
  const banked = (x: number, z: number): number =>
    lerp(lerp(Q.bank.west, Q.bank.axis, smooth(-9.5, -6.5, x)), Q.bank.east, smooth(6.5, 9.5, x)) + 0.9 * N.fbm(x * 0.4 + 60, z * 0.4, 2);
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
      sites.push({ x, z, r: 0.3, u: high(Math.max(1, Math.round(banked(x, z)))), wet: 0 });
    }
  }

  const relief = { u: 0, wet: 0, off: Infinity };
  const FAR = 5.5;
  const CELL = 2.75;
  const bins = new Map<string, SinterSite[]>();
  const bin = (x: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  const none: SinterSite[] = [];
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
  const joined = (x: number, z: number): { u: number; wet: number; off: number } => {
    let sw = 0;
    let su = 0;
    let sf = 0;
    let off = Infinity;
    for (const s of bins.get(bin(x, z)) ?? none) {
      const d = Math.hypot(x - s.x, z - s.z) - s.r;
      if (d <= 1e-3) {
        relief.u = s.u;
        relief.wet = s.wet;
        relief.off = 0;
        return relief;
      }
      if (d >= FAR) continue;
      const fade = 1 - d / FAR;
      const w = (fade * fade) / (Q.power === 2.5 ? d * d * Math.sqrt(d) : Math.pow(d, Q.power));
      sw += w;
      su += w * s.u;
      sf += w * s.wet;
      if (d < off) off = d;
    }
    relief.u = sw > 0 ? su / sw : 0;
    relief.wet = sw > 0 ? sf / sw : 0;
    relief.off = off;
    return relief;
  };
  binned();
  for (const p of pods) {
    const rim = away(RIM, p.x, p.z);
    const most = 0.85 * O.wall.steep * Math.max(0, rim - 0.45 - O.wall.sill);
    const u = rim < 1.6 && away(FOREIGN, p.x, p.z) > 2.4 ? high(Math.round(banked(p.x, p.z))) : joined(p.x, p.z).u;
    p.step = u >= 0.75 * STEP ? Math.max(1, Math.min(Math.floor(u / STEP), Math.floor(most / STEP - 0.5))) : 0;
  }
  for (const p of pods) sites.unshift({ x: p.x, z: p.z, r: 0.42, u: high(p.step), wet: 0 });
  binned();

  const made = { u: 0, wet: 0 };
  const sinter = (x: number, z: number): number => {
    lines(x, z);
    const j = joined(x, z);
    let u = j.u;
    made.wet = j.wet;
    if (j.off > 0) u += STEP * (Q.scallop[0] * N.fbm(x * 1.1 + 3, z * 1.1, 2) + Q.scallop[1] * N.fbm(x * 3.1, z * 3.1 + 7, 2)) * smooth(0, 0.45, j.off) * smooth(0.2 * STEP, STEP, u);
    u = Math.min(u, O.wall.steep * Math.max(0, near.rim - O.wall.sill) * (1 + O.wall.ragged * N.fbm(x * 0.6 + 70, z * 0.6, 2)));
    made.u = Math.max(0, u) * smooth(0.15, 1.3, near.open) * smooth(0.3, 2.2, near.foreign);
    return made.u;
  };

  return { sinter, made };
}
