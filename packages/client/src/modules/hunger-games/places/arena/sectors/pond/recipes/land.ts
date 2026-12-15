import { clamp01, lerp, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SlotIndex } from "../../../../../board/recipes/slots.ts";
import { checkPondLand } from "./land-check.ts";
import { makeRiseField } from "./land-rise.ts";
import type { LandPod, LandPuddle, LandRound, LandSlot, NearLines, PondLand, PondLie, PondPlaceKind, PondPlaceWord, PondSample } from "./land-spec.ts";

export { LIE, type PondDeepSpec, type PondLand, type PondLie, type PondPinSpec, type PondPlaceKind, type PondPlaceWord, type PondPuddleSpec, type PondSample } from "./land-spec.ts";

/** Builds the pure-maths pond heightfield, basin/rise sampler, and rule checker. */
export function makePondLand(frame: SectorFrame, O: PondLie, seed: number, clear: number): PondLand {
  const N = makeNoise(seed);
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const W = O.level;
  const P = O.pool;
  const named = (s: { readonly hex: FrameHex; readonly slot: SlotIndex }): string => `${s.hex.name}.S${s.slot}`;
  const kindOf = (word: PondPlaceWord): PondPlaceKind => (word.rock != null ? "rock" : word.isle != null ? "isle" : word.wade != null ? "wade" : "dry");
  const slots: LandSlot[] = frame.spots
    .filter((s) => s.hex.role === "landmark")
    .map((s) => {
      const word = O.places[named(s)] ?? {};
      return { ...s, word, kind: kindOf(word), rise: word.rise ?? 0, cut: undefined };
    });
  const dries = slots.filter((s) => s.kind === "dry");
  const pods: LandPod[] = frame.pods.filter((p) => p.hex.role === "landmark").map((p) => ({ ...p, rise: 0 }));
  for (const name of Object.keys(O.places)) if (!slots.some((s) => named(s) === name)) throw new Error(`pond: no slot of the landmark is called "${name}"`);

  const rounds: LandRound[] = P.rounds.map(([at, r]) => {
    const [x, z] = point(at);
    return { x, z, r };
  });
  const deeps = O.deeps.map((t) => {
    const a = point(t.at);
    const b = point(t.to ?? t.at);
    return { ax: a[0], az: a[1], bx: b[0], bz: b[1], mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2, r: t.radius, depth: t.depth };
  });
  const puddles: LandPuddle[] = O.puddles.map((p) => {
    const [x, z] = point(p.at);
    return { ...p, x, z, level: -0.4 * p.depth };
  });
  const toSeg = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
    const vx = bx - ax;
    const vz = bz - az;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 1e-9 ? clamp01(((x - ax) * vx + (z - az) * vz) / len2) : 0;
    return Math.hypot(x - ax - vx * t, z - az - vz * t);
  };
  const micro = (x: number, z: number): number => O.micro[0] * N.fbm(x * 0.4, z * 0.4, 3) + O.micro[1] * N.fbm(x * 2.2, z * 2.2, 2);

  const near: NearLines = { open: 0, foreign: 0, rim: 0, slot: Infinity, which: null };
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

  // ---------- the pond ----------
  const basin = (x: number, z: number): number => {
    let sum = 0;
    for (const c of rounds) {
      const p = c.r - Math.hypot(x - c.x, z - c.z);
      if (p > -7) sum += Math.exp(P.blend * p);
    }
    if (sum < 1e-9) return -9;
    let p = Math.log(sum) / P.blend + P.wobble[0] * N.fbm(x * 0.45 + 5, z * 0.45 - 2, 3) + P.wobble[1] * N.fbm(x * 1.7, z * 1.7 + 3, 2);
    for (const s of dries) p = Math.min(p, Math.hypot(x - s.x, z - s.z) - clear - P.beach[0] - P.keep.dry);
    return p;
  };
  const shore = (x: number, z: number): number => Math.min(basin(x, z), near.open - P.keep.open, near.foreign - P.keep.foreign, near.rim - P.keep.rim);
  const sunk = { depth: 0, deep: 0 };
  const bed = (x: number, z: number, p: number): { depth: number; deep: number } => {
    const room = smooth(clear + 0.05, clear + 0.8, near.slot);
    let d = P.shelf * smooth(0, 0.6, p) * (1 + 0.3 * N.fbm(x * 0.6, z * 0.6, 2));
    d += P.deep * smooth(0.9, 2.6, p) * smooth(-0.2, 0.3, N.fbm(x * 0.3 + 11, z * 0.3, 2)) * room;
    sunk.deep = 0;
    for (const t of deeps) {
      const far = toSeg(x, z, t.ax, t.az, t.bx, t.bz) * (1 + 0.22 * N.fbm(x * 0.8 + 21, z * 0.8, 2));
      if (far >= t.r) continue;
      const share = smooth(t.r, t.r * 0.35, far) * room;
      d += t.depth * share;
      sunk.deep = Math.max(sunk.deep, share);
    }
    sunk.depth = d;
    return sunk;
  };

  // ---------- the rise ----------
  const rise = makeRiseField(frame, O, N, clear, slots, pods, rounds, near, lines);
  const meadow = (x: number, z: number, p: number): number => micro(x, z) * smooth(0, 0.9, -p) + (W + 0.015) * smooth(P.dip, 0.25, -p);

  const puddle: { in: number; p: LandPuddle | null } = { in: 0, p: null };
  const puddleAt = (x: number, z: number): number => {
    puddle.in = 0;
    puddle.p = null;
    for (const p of puddles) {
      const d = Math.hypot(x - p.x, z - p.z) / (p.radius * (1 + 0.25 * N.fbm(x * 1.3 + p.x, z * 1.3, 2)));
      if (d < 1) {
        puddle.in = 1 - d;
        puddle.p = p;
      }
    }
    return puddle.in;
  };

  const out: PondSample = { y: 0, level: -Infinity, depth: -1, shore: -9, rise: 0, rock: 0, isle: 0, puddle: 0, wall: 0, deep: 0 };
  const blank = (): void => {
    out.y = 0; out.level = -Infinity; out.depth = -1; out.shore = -9; out.rise = 0;
    out.rock = 0; out.isle = 0; out.puddle = 0; out.wall = 0; out.deep = 0;
  };
  const R0 = clear + 0.1;
  const ground = (x: number, z: number): PondSample => {
    const u = rise(x, z);
    nearest(x, z);
    const b0 = basin(x, z);
    const p = Math.min(b0, near.open - P.keep.open, near.foreign - P.keep.foreign, near.rim - P.keep.rim);
    out.shore = p;
    out.rise = u;
    out.wall = smooth(O.wall.sill + 1.0, O.wall.sill, near.rim) * smooth(0.15, 0.6, u);
    const dryVal = meadow(x, z, b0) + u;
    let y = dryVal;
    if (p > -P.beach[0]) {
      const b = bed(x, z, p);
      y = lerp(dryVal, W - 0.015 - b.depth, smooth(-P.beach[0], P.beach[1], p));
      out.deep = b.deep;
    }
    const s = near.which;
    const d = near.slot;
    if (s && d < R0 + 1.2) {
      if (s.kind === "wade") {
        y = lerp(W - (s.word.wade as number), y, smooth(R0, R0 + 0.6, d));
      } else if (s.kind === "rock") {
        const a = Math.atan2(z - s.z, x - s.x);
        const skirt = lerp(O.rock.skirt[0], O.rock.skirt[1], clamp01(0.5 + 0.9 * N.fbm(Math.cos(a) * 1.3 + s.x, Math.sin(a) * 1.3 + s.z, 2)));
        const top = W + (s.word.rock as number) + O.rock.rough * N.fbm(x * 1.9 + 40, z * 1.9, 2) * smooth(0, 0.5, d - clear);
        const side = smooth(R0 + skirt, R0, d);
        if (side > 0) {
          y = Math.max(y, lerp(Math.min(y, W - 0.2) - 0.1, top, Math.pow(side, 0.7)));
          out.rock = smooth(0, 0.3, side);
        }
      } else if (s.kind === "isle") {
        const fall = Math.max(0, d - R0);
        const top = W + (s.word.isle as number) - O.isle.fall * fall * fall * (1 + 0.4 * N.fbm(x * 1.1 + 9, z * 1.1, 2));
        if (top > y) {
          y = top;
          out.isle = smooth(-0.05, 0.03, top - W);
        }
      }
    }
    for (const pd of pods) {
      const dd = Math.hypot(x - pd.x, z - pd.z);
      if (dd < 0.75 && y < W + 0.035) {
        const t = smooth(0.75, 0.42, dd);
        y = lerp(y, W + 0.035, t);
        out.rock = Math.max(out.rock, t * smooth(-0.3, -0.05, p));
      }
    }
    out.y = y;
    return out;
  };

  const sample = (x: number, z: number): PondSample => {
    blank();
    const h = hexAt(x, z);
    if (!h || h.role === "inner") return out;
    if (h.role === "middle") {
      const b0 = basin(x, z);
      out.shore = b0;
      let y = meadow(x, z, b0);
      const inside = puddleAt(x, z);
      if (inside > 0) {
        y -= puddle.p!.depth * smooth(0, 0.45, inside);
        out.puddle = inside;
        out.level = puddle.p!.level;
      }
      out.y = y * smooth(0.03, 0.6, Math.min(away(FOREIGN, x, z), away(STONE, x, z)));
      out.depth = out.level > -1 ? out.level - out.y : -1;
      return out;
    }
    ground(x, z);
    out.y *= smooth(0.03, 0.6, near.foreign) * smooth(0.01, 0.15, near.rim);
    if (out.y < W && out.shore > -P.beach[0] - 0.05) {
      out.level = W;
      out.depth = W - out.y;
    }
    return out;
  };
  const height = (x: number, z: number): number => sample(x, z).y;
  const standing = (x: number, z: number): number => {
    const s = sample(x, z);
    return s.depth > 0 ? s.level : s.y;
  };
  const shoreAt = (x: number, z: number): number => {
    const h = hexAt(x, z);
    if (h?.role !== "landmark") return Math.min(-0.01, basin(x, z));
    lines(x, z);
    return shore(x, z);
  };
  const dry = (x: number, z: number, gap = 0): boolean => {
    if (sample(x, z).depth > 0) return false;
    if (gap > 0) for (let i = 0; i < 6; i++) if (sample(x + Math.cos(i * 1.0472) * gap, z + Math.sin(i * 1.0472) * gap).depth > 0) return false;
    return true;
  };
  const check = (): string[] => checkPondLand({ frame, clear, level: W, slots, rounds, puddles, sample, height, standing });

  return {
    level: W,
    height,
    standing,
    sample,
    shore: shoreAt,
    dry,
    check,
    places: slots.map((s) => ({ hex: s.hex, slot: s.slot, x: s.x, z: s.z, kind: s.kind, rise: s.rise, name: named(s), y: standing(s.x, s.z) })),
    deeps: deeps.map((t) => ({ x: t.mx, z: t.mz, ax: t.ax, az: t.az, bx: t.bx, bz: t.bz, radius: t.r, depth: t.depth })),
    rounds,
    puddles,
    puddleAt: (x, z) => puddleAt(x, z),
  };
}
