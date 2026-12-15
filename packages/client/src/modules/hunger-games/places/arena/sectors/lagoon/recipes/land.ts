import { clamp01, lerp, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SlotIndex } from "../../../../../board/recipes/slots.ts";
import { checkLagoonLand } from "./check.ts";
import { makeLagoonSinter, type SinterPod, type SinterSlot } from "./sinter.ts";
import type { LagoonLand, LagoonLie, LagoonSample } from "./types.ts";
import { makeLagoonVents } from "./vents.ts";

/**
 * Pure-maths heightfield and water/sinter/spring classification for the sulphur lagoon sector.
 */

/** Builds the pure-maths lagoon heightfield, water/sinter sampler, and rule checker. */
export function makeLagoonLand(frame: SectorFrame, O: LagoonLie, seed: number, clear: number): LagoonLand {
  const N = makeNoise(seed);
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const W = O.level;
  const STEP = O.step;
  const P = O.pool;
  const Q = O.sinter;
  const T = Q.tread;
  const named = (s: { readonly hex: FrameHex; readonly slot: SlotIndex }): string => `${s.hex.name}.S${s.slot}`;
  const slots: SinterSlot[] = frame.spots
    .filter((s) => s.hex.role === "landmark")
    .map((s) => {
      const word = Q.shelves[named(s)] ?? {};
      return { ...s, step: word.step ?? 0, wet: word.wet ?? 0, cut: undefined };
    });
  const pods: SinterPod[] = frame.pods.filter((p) => p.hex.role === "landmark").map((p) => ({ ...p, step: 0 }));

  const rounds = P.rounds.map((entry) => {
    const [at, r] = entry;
    const wet = entry.length === 3 ? entry[2] : 0;
    const [x, z] = point(at);
    return { x, z, r, wet };
  });
  const throats = O.throats.map((t) => {
    const a = point(t.at);
    const b = point(t.to ?? t.at);
    return { ax: a[0], az: a[1], bx: b[0], bz: b[1], mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2, r: t.radius, depth: t.depth, boil: t.boil ?? 0 };
  });
  const springs = O.springs.map((s, k) => {
    const [x, z] = point(s.at);
    return { ...s, k, x, z, top: s.step * STEP + T.lip + 0.02 };
  });
  const ventCones = makeLagoonVents(O.cones, point, seed);
  const toSeg = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
    const vx = bx - ax;
    const vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-9 ? clamp01(((x - ax) * vx + (z - az) * vz) / len2) : 0;
    return Math.hypot(x - ax - vx * t, z - az - vz * t);
  };
  const micro = (x: number, z: number): number => O.micro[0] * N.fbm(x * 0.4, z * 0.4, 3) + O.micro[1] * N.fbm(x * 2.2, z * 2.2, 2);

  const near = { open: 0, foreign: 0, rim: 0, slot: Infinity, which: null as SinterSlot | null };
  const lines = (x: number, z: number): void => {
    near.open = away(OPEN, x, z);
    near.foreign = away(FOREIGN, x, z);
    near.rim = away(RIM, x, z);
  };
  const nearest = (x: number, z: number): void => {
    near.slot = Infinity;
    near.which = null;
    for (const s of slots) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < near.slot) {
        near.slot = d;
        near.which = s;
      }
    }
  };

  const shore = (x: number, z: number): number => {
    let sum = 0;
    for (const c of rounds) {
      const p = c.r - Math.hypot(x - c.x, z - c.z);
      if (p > -6) sum += Math.exp(P.blend * p);
    }
    if (sum < 1e-9) return -9;
    const p = Math.log(sum) / P.blend + P.wobble[0] * N.fbm(x * 0.45 + 5, z * 0.45 - 2, 3) + P.wobble[1] * N.fbm(x * 1.7, z * 1.7 + 3, 2);
    return Math.min(p, near.open - P.keep.open, near.foreign - P.keep.foreign, near.rim - P.keep.rim);
  };
  const deep = { depth: 0, boil: 0 };
  const bed = (x: number, z: number, p: number): { depth: number; boil: number } => {
    const room = smooth(clear + 0.05, clear + 0.75, near.slot);
    let d = P.shelf * smooth(0, 0.7, p) * (1 + 0.25 * N.fbm(x * 0.6, z * 0.6, 2));
    d += P.deep * smooth(0.8, 2.2, p) * smooth(-0.15, 0.3, N.fbm(x * 0.3 + 11, z * 0.3, 2)) * room;
    deep.boil = 0;
    for (const t of throats) {
      const far = toSeg(x, z, t.ax, t.az, t.bx, t.bz) * (1 + 0.22 * N.fbm(x * 0.8 + 21, z * 0.8, 2));
      if (far >= t.r) continue;
      d += t.depth * smooth(t.r, t.r * 0.4, far) * room;
      if (t.boil) deep.boil = Math.max(deep.boil, t.boil * Math.exp(-(((x - t.mx) ** 2 + (z - t.mz) ** 2) / (0.34 * t.r) ** 2)));
    }
    deep.depth = d;
    return deep;
  };

  const { sinter, made } = makeLagoonSinter({ frame, O, N, clear, slots, pods, springs, rounds, near, lines });

  const out: LagoonSample = {
    y: 0, pool: -1, level: -Infinity, depth: -1, shore: -9, step: 0, tread: 0, lip: 0, riser: 0,
    built: 0, flow: 0, cone: 0, mouth: 0, spring: -1, ring: 9, boil: 0, rim: 0, rise: 0,
  };
  const blank = (): void => {
    out.y = 0; out.pool = -1; out.level = -Infinity; out.depth = -1; out.shore = -9; out.step = 0;
    out.tread = out.lip = out.riser = 0; out.built = out.flow = out.cone = out.mouth = 0;
    out.spring = -1; out.ring = 9; out.boil = 0; out.rim = 0; out.rise = 0;
  };
  const ground = (x: number, z: number): LagoonSample => {
    const u = sinter(x, z);
    const flow = made.wet;
    nearest(x, z);
    const p = shore(x, z);
    const m = micro(x, z);
    out.shore = p;
    out.built = u;
    out.rim = smooth(O.wall.sill + 1.2, O.wall.sill, near.rim) * smooth(0.25 * STEP, STEP, u);
    const dry = m + P.crust * Math.exp(-(((p + 0.3) / 0.45) ** 2));
    let base = dry;
    if (p > -P.beach[0]) {
      const b = bed(x, z, p);
      base = lerp(dry, W - 0.03 - b.depth, smooth(-P.beach[0], P.beach[1], p));
      out.boil = b.boil;
    }
    const steps = u / STEP;
    const i = Math.floor(steps);
    let y = base;
    let pool = -1;
    let level = -Infinity;
    if (i < 1) {
      y = base + u * Q.foot * smooth(0.15, -0.3, p);
      if (p > -0.6 && y < W) {
        pool = 0;
        level = W;
      }
    } else {
      const e = 0.06;
      const keepOpen = near.open;
      const keepForeign = near.foreign;
      const keepRim = near.rim;
      const g = Math.hypot(sinter(x + e, z) - u, sinter(x, z + e) - u) / (e * STEP);
      near.open = keepOpen;
      near.foreign = keepForeign;
      near.rim = keepRim;
      const f = steps - i;
      const wr = Math.min(0.5, Math.max(0.04, T.riser * g));
      const wl = Math.min(0.3, Math.max(0.03, T.wide * g));
      const top = i * STEP + T.lip;
      const floor = i * STEP - T.dish;
      const below = i >= 2 ? (i - 1) * STEP - T.dish : base + Q.foot * STEP * smooth(0.15, -0.3, p);
      out.step = i;
      out.flow = flow * smooth(0.9, 1.4, near.rim);
      if (f < wr) {
        y = lerp(below, top, smooth(0, 1, f / wr));
        out.riser = 1 - Math.abs((2 * f) / wr - 1) * 0.3;
      } else if (f < wr + wl) {
        y = top;
        out.lip = 1;
      } else {
        const t = (f - wr - wl) / (1 - wr - wl);
        y = lerp(top, floor, smooth(0, 0.25, t));
        out.tread = 1;
        out.lip = smooth(0.25, 0, t);
        if (out.flow > 0.5) {
          pool = 100 + i;
          level = top - 0.008;
        }
      }
      y += m * 0.4;
    }
    for (const s of springs) {
      const d = Math.hypot(x - s.x, z - s.z);
      const R = s.radius * (1 + 0.1 * N.fbm((x - s.x) * 0.9 + 3 * s.k, (z - s.z) * 0.9, 2));
      const q = d / R;
      if (q > 2.2) continue;
      if (q < out.ring) {
        out.ring = q;
        out.spring = s.k;
      }
      const lipWide = 0.13 / R;
      if (q < 1) {
        y = s.top - 0.045 - s.depth * smooth(1, 0.32, q);
        pool = 200 + s.k;
        level = s.top - 0.012;
        out.tread = out.riser = 0;
        out.lip = smooth(0.8, 1, q) * 0.6;
        out.step = s.step;
      } else if (q < 1 + lipWide) {
        y = Math.max(y, s.top);
        pool = -1;
        level = -Infinity;
        out.lip = 1;
        out.tread = out.riser = 0;
      }
    }
    if (pool >= 0) {
      for (const pd of pods) {
        const d = Math.hypot(x - pd.x, z - pd.z);
        if (d < 0.62) {
          y = lerp(y, Math.max(y, level + 0.03), smooth(0.62, 0.4, d));
          if (y >= level) {
            pool = -1;
            level = -Infinity;
          }
        }
      }
    }
    out.y = y;
    out.pool = pool;
    out.level = level;
    return out;
  };
  ventCones.anchorBases(blank, ground, W);

  const sample = (x: number, z: number): LagoonSample => {
    blank();
    const h = hexAt(x, z);
    if (!h || h.role === "inner") return out;
    if (h.role === "middle") {
      out.y = micro(x, z) * smooth(0.03, 0.6, Math.min(away(FOREIGN, x, z), away(STONE, x, z)));
      return out;
    }
    ground(x, z);
    ventCones.apply(x, z, out);
    out.y *= smooth(0.03, 0.6, near.foreign) * smooth(0.01, 0.15, near.rim);
    out.depth = out.pool >= 0 ? out.level - out.y : -1;
    if (out.depth <= 0) out.boil = 0;
    return out;
  };
  const height = (x: number, z: number): number => sample(x, z).y;
  const standing = (x: number, z: number): number => {
    const s = sample(x, z);
    return s.pool >= 0 && s.level > s.y ? s.level : s.y;
  };

  const vents = ventCones.locate(sample);
  const boils = throats.filter((t) => t.boil > 0).map((t) => ({ x: t.mx, z: t.mz, radius: t.r * 0.34, strength: t.boil }));

  return {
    height,
    standing,
    sample,
    vents,
    boils,
    check: () => checkLagoonLand({ frame, clear, slots, sample, height }),
    springs: springs.map((s) => ({ name: s.name, x: s.x, z: s.z, radius: s.radius, level: s.top - 0.012 })),
    shelves: slots.map((s) => ({ hex: s.hex, slot: s.slot, x: s.x, z: s.z, step: s.step })),
  };
}
