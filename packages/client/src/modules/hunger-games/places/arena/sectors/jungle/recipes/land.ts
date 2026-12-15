import { lerp, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import { buildJungleCreek } from "./creek.ts";
import { checkJungleLand } from "./land-check.ts";
import type { JungleHeave, JungleLand, JungleLie, JunglePodState, JunglePuddleState, JungleSlotState } from "./land-types.ts";

/**
 * Pure-maths heightfield, creek channel, puddles, tree-heave, and rule checker for the jungle sector.
 */

/** Builds the pure-maths jungle heightfield, creek stations, puddles, and rule checker. */
export function makeJungleLand(frame: SectorFrame, O: JungleLie, seed: number, clear: number): JungleLand {
  const N = makeNoise(seed);
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const K = O.creek;
  const R = O.rake;

  const builtCreek = buildJungleCreek(frame, K, N);
  const { creek, creekAt, dry } = builtCreek;
  const { floor, surf, wide, deep: creekDeep } = creek;

  // ---------- slots, pods, puddles ----------
  const slots: JungleSlotState[] = frame.spots.filter((s) => s.hex.role === "landmark").map((s) => ({ ...s, level: 0 }));
  const pods: JunglePodState[] = frame.pods.filter((p) => p.hex.role === "landmark").map((p) => ({ ...p, level: 0 }));
  const puddles: JunglePuddleState[] = O.puddles.map((p) => {
    const [x, z] = point(p.at);
    return { ...p, x, z, level: -0.35 * p.depth };
  });
  let heave: readonly JungleHeave[] = [];

  // ---------- the lie of the land ----------
  const depth = (x: number, z: number): number => Math.min(away(OPEN, x, z), away(FOREIGN, x, z));
  const level = (x: number, z: number): number => smooth(0.1, 0.7, Math.min(away(FOREIGN, x, z), away(STONE, x, z))) * smooth(0.04, 0.4, away(RIM, x, z));
  const micro = (x: number, z: number): number => O.micro[0] * N.fbm(x * 0.55 + 40, z * 0.55, 3) + O.micro[1] * N.fbm(x * 2.3, z * 2.3 + 9, 2);
  const lift = (x: number, z: number): number => {
    const d = depth(x, z);
    const into = smooth(0.15, R.over, d);
    let h = R.height * into * (1 + lerp(R.west, R.east, smooth(-12, 12, x)));
    h += R.rough * N.fbm(x * 0.23 + 3, z * 0.23, 3) * smooth(1, 5, d);
    for (const m of O.rises) h += m.height * Math.exp(-((x - m.at[0]) ** 2 + (z - m.at[1]) ** 2) / (2 * m.spread ** 2)) * smooth(0.5, 3.2, d);
    return h;
  };
  const dell = (h: number, x: number, z: number): number => {
    const b = creekAt(x, z);
    return b.d > K.dell[1] ? h : lerp(h, (floor[b.i] as number) + 0.1 * Math.max(0, b.d - K.dell[0]) ** 2, smooth(K.dell[1], K.dell[0], b.d));
  };
  const bank = (x: number, z: number): number => {
    const across = lerp(O.rim.bank[0], O.rim.bank[1], smooth(1.0, 2.4, frame.podRoom(x, z))) * (1 + 0.3 * N.fbm(x * 0.5, z * 0.5 + 70, 2));
    const up = smooth(O.rim.sill, O.rim.sill + across, away(RIM, x, z));
    return lerp(up, up * up, 0.35);
  };
  const shelves = (h: number, x: number, z: number): number => {
    let best: JungleSlotState | null = null;
    let least = clear + 0.95;
    for (const s of slots) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < least) {
        least = d;
        best = s;
      }
    }
    if (best) return lerp(h, best.level, smooth(clear + 0.3 + 0.6 * (0.5 + 0.5 * N.fbm(x * 0.9 + 17, z * 0.9, 2)), clear + 0.04, least));
    for (const p of pods) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 1.0) return lerp(h, p.level, smooth(1.0, 0.42, d));
    }
    return h;
  };
  const channel = (h: number, x: number, z: number): number => {
    const b = creekAt(x, z);
    const half = (wide[b.i] as number) / 2;
    if (half < 0.02 || b.d > half + 1.0) return h;
    const surface = surf[b.i] as number;
    const side = lerp(Math.max(h, surface + 0.07), h, smooth(half + 0.35, half + 1.0, b.d));
    return lerp(side, surface - 0.03 - (creekDeep[b.i] as number) * Math.max(0, 1 - (b.d / half) ** 2), smooth(half + 0.35, half - 0.08, b.d));
  };
  const floorAt = (x: number, z: number): number => shelves(dell(lift(x, z), x, z), x, z) * bank(x, z);
  let levelled = false;
  const settle = (): void => {
    for (const s of slots) s.level = dell(lift(s.x, s.z), s.x, s.z);
    for (const p of pods) p.level = dell(lift(p.x, p.z), p.x, p.z);
    levelled = true;
  };
  const jungleAt = (x: number, z: number): number => {
    let h = floorAt(x, z);
    for (const t of heave) {
      const q = (x - t.x) ** 2 + (z - t.z) ** 2;
      const w = t.girth * 2.4;
      if (q < 9 * w * w) h += O.heave * t.girth * Math.exp(-q / (w * w));
    }
    return channel(h, x, z);
  };
  const puddle: { in: number; p: JunglePuddleState | null } = { in: 0, p: null };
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
  const height = (x: number, z: number): number => {
    const h = hexAt(x, z);
    if (!h || h.role === "inner") return 0;
    if (!levelled) settle();
    if (h.role === "landmark") {
      const b = creekAt(x, z);
      return (micro(x, z) * smooth(-0.1, 0.25, b.d - (wide[b.i] as number) / 2) + jungleAt(x, z)) * level(x, z);
    }
    const dip = puddleAt(x, z) > 0 ? puddle.p!.depth * smooth(0, 0.45, puddle.in) : 0;
    return (micro(x, z) * (dip > 0 ? 0.3 : 1) - dip) * level(x, z);
  };
  const water = (x: number, z: number): number => {
    const h = hexAt(x, z);
    if (!h) return -Infinity;
    if (h.role === "landmark") {
      const b = creekAt(x, z);
      return b.d < (wide[b.i] as number) / 2 ? (surf[b.i] as number) : -Infinity;
    }
    return h.role === "middle" && puddleAt(x, z) > 0 ? puddle.p!.level : -Infinity;
  };
  const standing = (x: number, z: number): number => Math.max(height(x, z), water(x, z));

  return {
    height,
    standing,
    water,
    depth,
    lift,
    dry,
    creekAt,
    puddles,
    puddleAt: (x, z) => puddleAt(x, z),
    creek,
    slots,
    pods,
    setHeave(list) {
      heave = list;
      levelled = false;
      builtCreek.resetCache();
    },
    check() {
      if (!levelled) settle();
      return checkJungleLand({ frame, creekCfg: K, creek, slots, pods, puddles, clear, height, water, creekAt });
    },
  };
}
