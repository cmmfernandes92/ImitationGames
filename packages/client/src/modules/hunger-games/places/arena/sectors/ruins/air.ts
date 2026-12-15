import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { makeMotes } from "../../../../../../stage/kit/land/motes.ts";
import { lerp, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { makeShafts } from "../../../../../../stage/kit/land/shafts.ts";
import { makeVapour, type VapourSource } from "../../../../../../stage/kit/land/vapour.ts";
import type { SectorFrame } from "../../../../board/recipes/sector-frame.ts";
import type { SectorHour } from "../types.ts";
import type { RuinConfig, RuinsShaftHexData, RuinsWormHexData } from "./recipes/config.ts";
import type { RuinsLand } from "./recipes/land-spec.ts";

/**
 * Atmospheric effects for the ruins sector: sun shafts, warm haze, and night glow-worms.
 */

type Motes = ReturnType<typeof makeMotes>;
type Shafts = ReturnType<typeof makeShafts>;
type Vapour = ReturnType<typeof makeVapour>;

interface HexFx {
  shafts?: Shafts;
  haze?: Vapour;
  worms?: Motes;
}

/** Lifecycle handle for the ruins sector's atmospheric effects. */
export interface RuinsAir {
  setTime(hour: SectorHour, toSun: THREE.Vector3): void;
  update(dt: number): void;
  dispose(): void;
}

/** Builds sun shafts, glow-worms, and warm haze per hex from baked anchor points. */
export function buildRuinsAir({
  O, frame, land, seed, parts, shafts, worms,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly seed: number;
  readonly parts: ReadonlyMap<string, { readonly fx: THREE.Group }>;
  readonly shafts: readonly RuinsShaftHexData[];
  readonly worms: readonly RuinsWormHexData[];
}): RuinsAir {
  const A = O.air;
  const C = O.colors;
  const { k, hexAt, world } = frame;
  const { height } = land;

  const hazeOf = (x: number, y: number, z: number): VapourSource => ({
    at: world(x, y, z),
    spread: [1.5 * k, 0.2 * k, 1.5 * k],
    rise: [0, 0.012 * k, 0],
    loose: 0.5, life: A.haze.life, size: [A.haze.size[0] * k, A.haze.size[1] * k], opacity: A.haze.opacity, count: A.haze.count, bend: 0.5,
  });

  const shaftsByHex = new Map(shafts.map((s) => [s.hex, s]));
  const wormsByHex = new Map(worms.map((w) => [w.hex, w.spots]));

  const fx: HexFx[] = [];
  for (const h of frame.hexes) {
    const layer = parts.get(h.key)!.fx;
    const own: HexFx = {};
    const shaft = shaftsByHex.get(h.key);
    if (shaft && shaft.spots.length) {
      own.shafts = makeShafts({ spots: shaft.spots, length: shaft.length, width: [1.0, 2.2], seed: seed + 9 + fx.length, name: `ruins-shafts ${h.key}` });
      layer.add(own.shafts.mesh);
    }
    const wormSpots = wormsByHex.get(h.key);
    if (wormSpots && wormSpots.length) {
      own.worms = makeMotes({ spots: wormSpots, wander: [0.25, 0.08, 0.25], size: 0.026, color: C.worm, blink: 1, pace: 0.7, seed: seed + 7 + fx.length, name: `ruins-glow-worms ${h.key}` });
      layer.add(own.worms.mesh);
    }
    const sources = A.haze.spots.filter(([x, z]) => hexAt(x, z) === h).map(([x, z]) => hazeOf(x, height(x, z) + A.haze.lift, z));
    if (sources.length) {
      own.haze = makeVapour({ seed: seed + 5 + fx.length, name: `ruins-haze ${h.key}`, sources });
      layer.add(own.haze.mesh);
    }
    fx.push(own);
  }

  const lit = new THREE.Color();
  const gold = new THREE.Color();
  const down = new THREE.Vector3();

  return {
    setTime(hour, toSun) {
      const night = nightOf(hour);
      const dusk = smooth(20, 8, hour.sun.elevation) * (1 - night);
      lit.set(hour.sun.color);
      down.copy(toSun).negate();
      for (const o of fx) o.shafts?.set({ toSun: down, color: lit, strength: A.light * (1 - night) * (1 + 1.2 * dusk) });
      airLight(hour, lit);
      const H = A.haze.hours;
      gold.setRGB(lerp(A.haze.gold[0], 1, night), lerp(A.haze.gold[1], 1, night), lerp(A.haze.gold[2], 1, night)).multiply(lit);
      for (const o of fx) {
        o.haze?.set({ color: gold, base: gold, wind: O.wind, fade: lerp(lerp(H.day, H.dusk, dusk), H.night, night) });
        o.worms?.set({ glow: 2.2 * Math.sqrt(night) });
      }
    },
    update(dt) {
      for (const o of fx) {
        o.shafts?.update(dt);
        o.haze?.update(dt);
        o.worms?.update(dt);
      }
    },
    dispose() {
      for (const o of fx) {
        o.shafts?.dispose();
        o.haze?.dispose();
        o.worms?.dispose();
      }
    },
  };
}
