import type { PaintOut, PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { blend, clamp01, lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { ForestBrook } from "./brook.ts";
import { DESIGN, polar, type ForestMaterialKey, type ForestPineRoot, type WoodConfig } from "./config.ts";
import type { ForestFrame, LocalHex } from "./layout.ts";

/** Great-pine placement, sector heightfield and ground paint, inner stone mask, and slot/pod/border validation. */

export interface PineSpec extends ForestPineRoot {
  readonly root: number;
  readonly reach: number;
  readonly height: number;
  readonly crown: number;
  readonly seed: number;
  readonly turn: number;
  readonly make: { readonly boughs: readonly [number, number]; readonly ragged: number; readonly whorl: number; readonly hang?: number };
}

export interface GiantSpec {
  readonly butt: [number, number];
  readonly top: [number, number];
  readonly girth: number;
  readonly length: number;
  lie: [number, number];
}

export interface RockBlock {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

export interface ForestTerrainPlan {
  readonly giant: GiantSpec;
  readonly pines: readonly ForestPineRoot[];
  alongGiant(x: number, z: number): [number, number];
}

export interface ForestPlan extends ForestTerrainPlan {
  readonly blocks: readonly RockBlock[];
  readonly pines: readonly PineSpec[];
}

export interface ForestTerrain {
  height(x: number, z: number): number;
  standing(x: number, z: number): number;
  lush(x: number, z: number, h?: LocalHex | null): number;
  paint(out: PaintOut, pt: Readonly<PaintPoint>): void;
}

/** Deterministic fallen-giant footprint helper shared between the bake recipe and load-time terrain heightfield. */
export function makeGiantPlan(O: WoodConfig): { readonly giant: GiantSpec; alongGiant(x: number, z: number): [number, number] } {
  const G = O.giant;
  const giant: GiantSpec = { ...G, length: Math.hypot(G.top[0] - G.butt[0], G.top[1] - G.butt[1]), lie: [0, 0] };
  const alongGiant = (x: number, z: number): [number, number] => {
    const vx = G.top[0] - G.butt[0];
    const vz = G.top[1] - G.butt[1];
    const t = clamp01(((x - G.butt[0]) * vx + (z - G.butt[1]) * vz) / (vx * vx + vz * vz));
    return [t, Math.hypot(x - G.butt[0] - vx * t, z - G.butt[1] - vz * t)];
  };
  return { giant, alongGiant };
}

/** Places the fallen giant geometry footprint and chooses old-growth pine sites across the landmark hexes. */
export function planGreatPines(
  O: WoodConfig,
  layout: ForestFrame,
  brook: ForestBrook,
  things: SectorPlotCollector<ForestMaterialKey>,
  r: Random,
): ForestPlan {
  const S = DESIGN;
  const R = O.rise;
  const { giant, alongGiant } = makeGiantPlan(O);
  const blocks: RockBlock[] = [
    ...O.boulders.map((b) => ({ x: b.at[0], z: b.at[1], r: b.size * 0.55 })),
    ...O.crags.map((c) => ({ x: c.at[0], z: c.at[1], r: c.radius * 1.3 })),
  ];
  const pines: PineSpec[] = [];
  for (const h of layout.wood) {
    const sites: { x: number; z: number; free: number; order: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const site = (deg: number, d: number, free: number): void => {
        const [x, z] = polar(deg, d);
        sites.push({ x: h.c[0] + x, z: h.c[1] + z, free, order: r() });
      };
      site(60 * i, S / 3, 1.6);
      site(60 * i, (2 * S) / 3 - 0.35, 1.15);
      site(60 * i + 30, (S / 3) * 0.866, 1.26);
      site(60 * i + 13, (S / 3) * 0.89, 1.3);
      site(60 * i + 47, (S / 3) * 0.89, 1.3);
      site(60 * i, S / 2, 1.26);
      site(60 * i, S * 0.41, 1.3);
      site(60 * i, S * 0.58, 1.2);
      const [ux, uz] = polar(60 * i, 0.75 * S);
      const [sx, sz] = polar(60 * i + 90, 1.08);
      sites.push(
        { x: h.c[0] + ux + sx, z: h.c[1] + uz + sz, free: 0.8, order: r() },
        { x: h.c[0] + ux - sx, z: h.c[1] + uz - sz, free: 0.8, order: r() },
      );
    }
    sites.sort((a, b) => a.order - b.order);
    for (const s of sites) {
      const girth = Math.min(s.free / 2.4, range(r, O.pines.girth[0], O.pines.girth[1]));
      const root = girth * 2.3;
      const slack = Math.max(0, s.free - root - 0.05);
      const a = r() * 6.28;
      const d = slack * r();
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      const deep = layout.depth(x, z);
      const reach = O.pines.reach[0] + girth * O.pines.reach[1];
      if (r() > O.pines.thick * smooth(O.pines.from[0], O.pines.from[1], deep) * lerp(O.pines.west, 1, smooth(-10, -3.5, x))) continue;
      if (things.room(x, z) < root - 0.06 || layout.podRoom(x, z) < root * 0.5 || layout.away(layout.LINES, x, z) < 0.55 || layout.away(layout.RIM, x, z) < R.sill + R.scarp[1] + 0.1 + root * 0.4) continue;
      if (layout.away(layout.FOREIGN, x, z) < reach + 0.2) continue;
      if (!brook.dry(x, z, root * 0.7 + 0.25) || alongGiant(x, z)[1] < root * 0.7 + 0.55) continue;
      if (blocks.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + root * 0.6)) continue;
      if (pines.some((p) => Math.hypot(x - p.x, z - p.z) < Math.max(1.5, (root + p.root) * 0.8))) continue;
      const tall = O.pines.height[0] + girth * O.pines.height[1] + range(r, -1.2, 1.8) - (layout.away(layout.RIM, x, z) < 2.6 ? 1.2 : 0);
      pines.push({
        x, z, girth, root, reach, height: tall,
        crown: range(r, O.pines.crown[0], O.pines.crown[1]),
        seed: Math.floor(r() * 1e6),
        turn: r() * 6.28,
        make: O.pines.make,
      });
    }
  }
  return { giant, blocks, pines, alongGiant };
}

/** Builds the forest sector heightfield, standing water elevation, lushness, and ground paint callback. */
export function buildForestTerrain(
  O: WoodConfig,
  N: Noise,
  layout: ForestFrame,
  brook: ForestBrook,
  plan: ForestTerrainPlan,
): ForestTerrain {
  const C = O.colors;
  const R = O.rise;
  const B = O.brook;
  const G = O.giant;
  const { giant, pines, alongGiant } = plan;
  const { away, hexAt, depth, podRoom, FOREIGN, STONE, RIM, OPEN, landings } = layout;

  const level = (x: number, z: number): number => smooth(0.1, 0.7, Math.min(away(FOREIGN, x, z), away(STONE, x, z))) * smooth(0.04, 0.4, away(RIM, x, z));
  const micro = (x: number, z: number): number => 0.026 * N.fbm(x * 0.55 + 40, z * 0.55, 3) + 0.011 * N.fbm(x * 2.3, z * 2.3 + 9, 2);
  const rake = (x: number, z: number): number => {
    const deep = depth(x, z);
    let h = R.height * lerp(R.west, 1, smooth(-10, -3.5, x)) * lerp(1, R.east, smooth(4, 10, x)) * smooth(0.2, R.over, deep);
    h += 0.2 * N.fbm(x * 0.21 + 3, z * 0.21, 3) * smooth(1.2, 5, deep);
    for (const kn of O.knolls) h += kn.height * Math.exp(-((x - kn.at[0]) ** 2 + (z - kn.at[1]) ** 2) / (2 * kn.spread ** 2)) * smooth(0.6, 3, deep);
    return Math.max(h, 0.02);
  };
  const scarp = (x: number, z: number): number => {
    const across = lerp(R.scarp[0], R.scarp[1], smooth(1.0, 2.4, podRoom(x, z))) * (1 + 0.25 * N.fbm(x * 0.5, z * 0.5 + 70, 2));
    const up = smooth(R.sill, R.sill + across, away(RIM, x, z));
    const bed = up * 3;
    const step = Math.floor(bed);
    return lerp(up, Math.min(1, (step + smooth(0.3, 0.72, bed - step)) / 3), 0.8);
  };
  const dell = (h: number, x: number, z: number): number => {
    const b = brook.brookAt(x, z);
    return b.d > B.dell[1] ? h : lerp(h, (brook.prof[b.i] as number) + 0.09 * Math.max(0, b.d - B.dell[0]) ** 2, smooth(B.dell[1], B.dell[0], b.d));
  };
  for (const s of landings) s.level = dell(rake(s.x, s.z), s.x, s.z);
  const landing = (h: number, x: number, z: number): number => {
    let best: (typeof landings)[number] | null = null;
    let least = 1.5;
    for (const s of landings) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < least) {
        least = d;
        best = s;
      }
    }
    return best ? lerp(h, best.level, 0.8 * smooth(1.5, 0.8, least)) : h;
  };
  const floorAt = (x: number, z: number): number => landing(dell(rake(x, z), x, z), x, z) * scarp(x, z);
  giant.lie = [floorAt(G.butt[0], G.butt[1]), floorAt(G.top[0], G.top[1])];
  const channel = (h: number, x: number, z: number): number => {
    const b = brook.brookAt(x, z);
    const half = (brook.wide[b.i] as number) / 2;
    if (half < 0.02 || b.d > half + 1.0) return h;
    const surface = brook.surf[b.i] as number;
    const deepest = 0.15 + 0.12 * smooth(0.5, 1.1, half);
    const bank = lerp(Math.max(h, surface + 0.07), h, smooth(half + 0.4, half + 1.0, b.d));
    return lerp(bank, surface - 0.03 - deepest * Math.max(0, 1 - (b.d / half) ** 2), smooth(half + 0.4, half - 0.08, b.d));
  };
  const woodAt = (x: number, z: number): number => {
    let h = floorAt(x, z);
    const [t, d] = alongGiant(x, z);
    if (d < 1.1) h = lerp(h, lerp(giant.lie[0], giant.lie[1], t), 0.85 * smooth(1.1, 0.4, d));
    for (const p of pines) {
      const q = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (q < 4) h += 0.3 * p.girth * Math.exp(-q / 0.6);
    }
    return channel(h, x, z);
  };
  const height = (x: number, z: number): number => {
    const h = hexAt(x, z);
    if (!h || h.role === "inner") return 0;
    return (micro(x, z) + (h.role === "landmark" ? woodAt(x, z) : 0)) * level(x, z);
  };
  const standing = (x: number, z: number): number => {
    const h = height(x, z);
    const b = brook.brookAt(x, z);
    return b.d < (brook.wide[b.i] as number) / 2 ? Math.max(h, brook.surf[b.i] as number) : h;
  };

  const duff = (x: number, z: number): number => {
    let most = 0;
    for (const p of pines) {
      const q = (x - p.x) ** 2 + (z - p.z) ** 2;
      const w = 1.0 + p.girth * 2.2;
      if (q < 9 * w * w) most = Math.max(most, Math.exp(-q / (2 * w * w)));
    }
    return most;
  };
  const lush = (x: number, z: number, h: LocalHex | null = hexAt(x, z)): number => {
    const cover = h?.role === "landmark" ? lerp(0.62, 1, smooth(0.8, 6, depth(x, z))) : lerp(0.62, 0.4, smooth(0, 12, away(OPEN, x, z)));
    return clamp01((0.62 + 1.5 * N.fbm(x * 0.7, z * 0.7, 3) + 0.5 * N.fbm(x * 2.1 + 5, z * 2.1, 2)) * cover);
  };
  const paint = (out: PaintOut, { x, z, up }: Readonly<PaintPoint>): void => {
    const h = hexAt(x, z);
    const inWood = h?.role === "landmark";
    const settled = smooth(0, 1.0, away(FOREIGN, x, z)) * (inWood ? smooth(0, 0.35, away(RIM, x, z)) : 1);
    const deep = inWood ? smooth(0.8, 7, depth(x, z)) : 0;
    const n = N.fbm(x * 0.7, z * 0.7, 3);
    const fine = N.fbm(x * 2.8 + 3, z * 2.8, 2);
    let wet = 0;
    let bank = 0;
    if (inWood) {
      const b = brook.brookAt(x, z);
      const half = (brook.wide[b.i] as number) / 2;
      if (half > 0.02) {
        wet = smooth(half + 0.45, half - 0.1, b.d);
        bank = Math.exp(-(((b.d - half - 0.35) / 0.4) ** 2));
      }
    }
    blend(out.base, C.humus, C.earth, clamp01(0.6 - 0.46 * deep + 0.32 * n));
    blend(out.base, out.base, C.duff, Math.max(0.8 * duff(x, z), 0.6 * smooth(0.02, 0.36, N.fbm(x * 0.3 + 90, z * 0.3 - 20, 2))) * (1 - wet));
    blend(out.base, out.base, C.bed, wet);
    blend(out.base, out.base, C.scarp, smooth(0.84, 0.58, up) * (1 - wet));
    blend(out.base, C.earth, out.base, settled);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.25 * n * settled);
    blend(out.over, C.moss, C.mossLit, clamp01(0.5 + 0.9 * N.fbm(x * 0.45 + 8, z * 0.45, 2)));
    blend(out.over, out.over, C.mossDry, 0.7 * smooth(0.1, 0.5, N.fbm(x * 1.1 + 21, z * 1.1, 3)));
    out.mix = clamp01(lush(x, z, h) + 0.3 * fine * (0.3 + 0.7 * deep) + 0.6 * bank) * (1 - wet) * settled * smooth(0.3, 0.6, up);
  };

  return { height, standing, lush, paint };
}

/** Pure inner-hex moss-cushion and Capitol stone transition masks shared by recipe scatter and load-time paving. */
export function createForestStoneMask(
  layout: ForestFrame,
  O: WoodConfig,
  N: Noise,
  cushions: readonly (readonly [number, number, number])[],
): { readonly cushion: (x: number, z: number) => number; readonly stoneAt: (x: number, z: number) => number } {
  const { STONE, FOREIGN, away } = layout;
  const [creepSoil] = O.inner.creep;
  const cushion = (x: number, z: number): number => {
    let most = 0;
    for (const [cx, cz, across] of cushions) {
      most = Math.max(most, 1 - Math.hypot(x - cx, z - cz) / (across * (1 + 0.45 * N.fbm(x * 2.4 + 31, z * 2.4, 2))));
    }
    return Math.max(0, most);
  };
  const stoneAt = (x: number, z: number): number =>
    Math.max(
      Math.min(smooth(0.25, creepSoil, away(STONE, x, z) + 1.1 * N.fbm(x * 0.45 + 60, z * 0.45, 2)), 1 - 0.75 * smooth(0, 0.6, cushion(x, z))),
      smooth(1.1, 0.25, away(FOREIGN, x, z)),
    );
  return { cushion, stoneAt };
}

/** Warns if any slot disc is too steep or flooded, any corner pod cannot stand, or any foreign border is non-zero. */
export function validateSectorGround(layout: ForestFrame, terrain: ForestTerrain): void {
  const { height, standing } = terrain;
  for (const s of layout.SPOTS) {
    if (s.hex.role === "inner") continue;
    let low = Infinity;
    let high = -Infinity;
    let wet = 0;
    for (let i = 0; i < 8; i++) {
      const x = s.x + Math.cos(i * 0.785) * layout.clear * 0.95;
      const z = s.z + Math.sin(i * 0.785) * layout.clear * 0.95;
      const h = height(x, z);
      low = Math.min(low, h);
      high = Math.max(high, h);
      wet = Math.max(wet, standing(x, z) - h);
    }
    if (high - low > 0.45) console.warn(`forest: the ground under slot ${s.slot} of ${s.hex.key} is steep (${(high - low).toFixed(2)} m across its clear disc)`);
    if (wet > 0.04) console.warn(`forest: there is water (${wet.toFixed(2)} m) under slot ${s.slot} of ${s.hex.key}`);
  }
  for (const [x, z] of layout.PODS) {
    if (Math.abs(height(x + 0.3, z) - height(x - 0.3, z)) + Math.abs(height(x, z + 0.3) - height(x, z - 0.3)) > 0.3 || standing(x, z) - height(x, z) > 0.02) {
      console.warn(`forest: a pod could not stand at the corner at ${x.toFixed(1)}, ${z.toFixed(1)} (the ground round it: ${[height(x + 0.3, z), height(x - 0.3, z), height(x, z + 0.3), height(x, z - 0.3)].map((v) => v.toFixed(2)).join(", ")})`);
    }
  }
  for (const s of layout.FOREIGN) {
    for (let t = 0; t <= 1; t += 0.1) {
      const h = height(lerp(s[0], s[2], t), lerp(s[1], s[3], t));
      if (Math.abs(h) > 1e-4) console.warn(`forest: the ground is at ${h.toFixed(3)} on a line shared with another sector`);
    }
  }
}
