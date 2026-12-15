import { makeMotes } from "../../../../../../stage/kit/land/motes.ts";
import { makeShafts } from "../../../../../../stage/kit/land/shafts.ts";
import { makeVapour, type VapourSource } from "../../../../../../stage/kit/land/vapour.ts";
import { makeShoal, type Shoal } from "../../../../../../stage/kit/nature/fish.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { MereConfig, PondFireflyHexData, PondSwimmerData } from "./recipes/config.ts";
import type { PondLand } from "./recipes/land-spec.ts";

/**
 * Builds animated aquatic and atmospheric effects (swimming fish, mist, light shafts, fireflies) from baked recipe points.
 */

/** Per-hex animated effect handles. */
export interface HexFx {
  fish?: Shoal;
  mist?: ReturnType<typeof makeVapour>;
  shafts?: ReturnType<typeof makeShafts>;
  fireflies?: ReturnType<typeof makeMotes>;
}

/** Inputs for populating animated aquatic and atmospheric effects across the pond sector. */
export interface PondLifeInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly seed: number;
  readonly land: PondLand;
  readonly swimmers: readonly PondSwimmerData[];
  readonly fireflies: readonly PondFireflyHexData[];
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
}

/** Populates per-hex animated effects into each hex's fx layer. */
export function buildPondLife({ O, F, seed, land, swimmers, fireflies, parts }: PondLifeInputs): HexFx[] {
  const C = O.colors;
  const { k, hexAt, world } = F;
  const W = land.level;
  const M = O.mist;
  const breaths = land.rounds.map((c) => ({ hex: hexAt(c.x, c.z), x: c.x, z: c.z, wide: c.r }));
  const source = (b: { readonly x: number; readonly z: number; readonly wide: number }): VapourSource => ({
    at: world(b.x, W + M.lift, b.z),
    spread: [b.wide * 0.7 * k, 0.08 * k, b.wide * 0.6 * k],
    rise: [0, 0.035 * k, 0],
    loose: 0.5, life: M.life, size: [M.size[0] * k, M.size[1] * k], opacity: M.opacity, count: M.count, bend: 0.5,
  });

  const firefliesByHex = new Map(fireflies.map((f) => [f.hex, f.spots]));
  const fx: HexFx[] = [];
  for (const h of F.hexes) {
    const layer = parts.get(h.key)!.fx;
    const own: HexFx = {};
    const mine = swimmers.filter((s) => s.hex === h.key);
    if (mine.length) {
      own.fish = makeShoal({ fish: mine, seed: seed + 3 + fx.length, name: `pond-fish ${h.key}` });
      layer.add(own.fish.mesh);
    }
    const sources = breaths.filter((b) => b.hex === h).map(source);
    if (sources.length) {
      own.mist = makeVapour({ seed: seed + 5 + fx.length, name: `pond-mist ${h.key}`, sources });
      layer.add(own.mist.mesh);
    }
    const shafts = O.shafts.spots
      .filter(([x, z]) => hexAt(x, z) === h)
      .map(([x, z]): [number, number, number] => [x, Math.max(land.standing(x, z), W) - 0.2, z]);
    if (shafts.length) {
      own.shafts = makeShafts({ spots: shafts, length: O.shafts.length, width: O.shafts.width, seed: seed + 9 + fx.length, name: `pond-shafts ${h.key}` });
      layer.add(own.shafts.mesh);
    }
    const spots = firefliesByHex.get(h.key);
    if (spots && spots.length) {
      own.fireflies = makeMotes({
        spots: spots.map((p) => world(p[0], p[1], p[2])),
        wander: [0.7, 0.3, 0.7], size: 0.03, color: C.firefly, blink: 1, pace: 1, seed: seed + 7 + fx.length, name: `pond-fireflies ${h.key}`,
      });
      layer.add(own.fireflies.mesh);
    }
    fx.push(own);
  }

  return fx;
}
