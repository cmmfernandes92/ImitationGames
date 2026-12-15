import { makeMotes } from "../../../../../../stage/kit/land/motes.ts";
import { makeShafts } from "../../../../../../stage/kit/land/shafts.ts";
import { makeVapour, type VapourSource } from "../../../../../../stage/kit/land/vapour.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { JungleBreathData, JungleHexSpots, MawConfig } from "./recipes/config.ts";

/**
 * Atmospheric effects per hex (sun shafts, fireflies, flower lures, creek mist, and haze) assembled from baked spots.
 */

type Motes = ReturnType<typeof makeMotes>;
type Shafts = ReturnType<typeof makeShafts>;
type Vapour = ReturnType<typeof makeVapour>;

/** Per-hex atmospheric particle and vapour effect handles. */
export interface HexFx {
  shafts?: Shafts;
  fireflies?: Motes;
  lures?: Motes;
  mist?: Vapour;
  haze?: Vapour;
}

/** Builds per-hex shafts, motes, mist, and haze effects from precomputed recipe anchor points. */
export function buildJungleAir(params: {
  readonly O: MawConfig;
  readonly F: SectorFrame;
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
  readonly throats: readonly (readonly [number, number, number])[];
  readonly breaths: readonly JungleBreathData[];
  readonly shafts: readonly JungleHexSpots[];
  readonly fireflies: readonly JungleHexSpots[];
  readonly seed: number;
}): HexFx[] {
  const { O, F, parts, throats, breaths, shafts, fireflies, seed } = params;
  const C = O.colors;
  const M = O.mist;
  const { k, hexAt, world } = F;

  const source = (b: JungleBreathData): VapourSource => {
    const Q = M[b.kind];
    return {
      at: world(b.x, b.y, b.z),
      spread: [b.wide * k, 0.12 * k, b.wide * k],
      rise: [0, (b.kind === "creek" ? 0.035 : 0.01) * k, 0],
      loose: 0.5, life: Q.life, size: [Q.size[0] * k, Q.size[1] * k], opacity: Q.opacity, count: Q.count,
      bend: b.kind === "creek" ? 0.25 : 0.4,
    };
  };

  const shaftsByHex = new Map(shafts.map((s) => [s.hex, s.spots]));
  const firefliesByHex = new Map(fireflies.map((s) => [s.hex, s.spots]));

  const fx: HexFx[] = [];
  for (const h of F.hexes) {
    const layer = parts.get(h.key)!.fx;
    const own: HexFx = {};
    const shaftSpots = shaftsByHex.get(h.key);
    if (shaftSpots && shaftSpots.length) {
      own.shafts = makeShafts({
        spots: shaftSpots,
        length: 9, width: [0.9, 2.1], seed: seed + 9 + fx.length, name: `jungle-shafts ${h.key}`,
      });
      layer.add(own.shafts.mesh);
    }
    const fireflySpots = firefliesByHex.get(h.key);
    if (fireflySpots && fireflySpots.length) {
      own.fireflies = makeMotes({
        spots: fireflySpots.map((p) => world(p[0], p[1], p[2])),
        wander: [0.7, 0.3, 0.7], size: 0.03, color: C.firefly, blink: 1, pace: 1, seed: seed + 7 + fx.length, name: `jungle-fireflies ${h.key}`,
      });
      layer.add(own.fireflies.mesh);
    }
    const lures = throats.filter((t) => hexAt(t[0], t[2]) === h);
    if (lures.length) {
      own.lures = makeMotes({
        spots: lures.map((p) => world(p[0], p[1], p[2])),
        wander: [0.004, 0.004, 0.004], size: 0.16 * k, color: O.glow.color, blink: 0.25, pace: 0.6, seed: seed + 4 + fx.length, name: `jungle-lures ${h.key}`,
      });
      layer.add(own.lures.mesh);
    }
    for (const kind of ["mist", "haze"] as const) {
      const sources = breaths.filter((b) => b.hex === h.key && (b.kind === "haze") === (kind === "haze")).map(source);
      if (!sources.length) continue;
      own[kind] = makeVapour({ seed: seed + 5 + fx.length + (kind === "haze" ? 50 : 0), name: `jungle-${kind} ${h.key}`, sources });
      layer.add(own[kind]!.mesh);
    }
    fx.push(own);
  }

  return fx;
}
