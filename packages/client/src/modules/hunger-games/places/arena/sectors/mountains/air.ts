import { makeVapour, type VapourSource } from "../../../../../../stage/kit/land/vapour.ts";
import type { FrameHex, SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { RangeConfig } from "./recipes/config.ts";

/**
 * Summit spindrift and mountain-cloud vapour systems for landmark hexes.
 */

/** Vapour particle system instance returned by `makeVapour`. */
export type MountainsVapour = ReturnType<typeof makeVapour>;

/** Builds per-hex spindrift and cloud vapour meshes across the landmark massif hexes. */
export function buildMountainsAir(params: {
  readonly F: SectorFrame;
  readonly O: RangeConfig;
  readonly seed: number;
  readonly range3: readonly FrameHex[];
  readonly height: (x: number, z: number) => number;
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
}): MountainsVapour[] {
  const { F, O, seed, range3, height, parts } = params;
  const { k, hexAt, point, world } = F;
  const airs: MountainsVapour[] = [];
  const gust = Math.hypot(O.wind[0], O.wind[2]) || 1;
  const blow: [number, number] = [O.wind[0] / gust, O.wind[2] / gust];
  for (const h of range3) {
    const sources: VapourSource[] = [];
    for (const s of O.air.spindrift) {
      const [x, z] = point(s.at);
      if (hexAt(x - 0.01, z + 0.01) !== h) continue;
      sources.push({
        at: world(x, height(x, z) - 0.15, z),
        spread: [0.35 * k, 0.2 * k, 0.35 * k],
        rise: [blow[0] * 2.3, 0.3, blow[1] * 2.3],
        loose: 0.3, life: 2.6, size: [0.14 * k, s.size * k], opacity: 0.17, count: s.count, bend: 0.4,
      });
    }
    for (const c of O.air.cloud) {
      const [x, z] = point(c.at);
      if (hexAt(x, z) !== h) continue;
      sources.push({
        at: world(x, height(x, z) + c.lift, z),
        spread: [c.spread * k, 0.25 * k, c.spread * 0.8 * k],
        rise: [blow[0] * 0.35, 0.04, blow[1] * 0.35],
        loose: 0.5, life: 9, size: [0.7 * k, 2.3 * k], opacity: 0.085, count: c.count, bend: 1,
      });
    }
    if (!sources.length) continue;
    const air = makeVapour({ seed: seed + 5 + airs.length, name: `mountains-air ${h.key}`, sources });
    parts.get(h.key)!.fx.add(air.mesh);
    airs.push(air);
  }
  return airs;
}
