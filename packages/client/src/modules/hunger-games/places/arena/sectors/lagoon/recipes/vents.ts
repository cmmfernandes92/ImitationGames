import { makeVent, type VentRise } from "../../../../../../../stage/kit/land/recipes/vents.ts";
import type { FramePointRef } from "../../../../../board/recipes/sector-frame.ts";
import type { LagoonConeSpec, LagoonLand, LagoonSample } from "./types.ts";

/**
 * Volcanic vent cone placement, base elevation anchoring, surface union, and mouth summit discovery.
 */

interface PlacedCone extends LagoonConeSpec {
  readonly x: number;
  readonly z: number;
  readonly lean: readonly [number, number];
  base: number | null;
  readonly cone: (dx: number, dz: number) => VentRise;
}

/** Placed lagoon vent cones with heightfield application and mouth summit lookup. */
export interface LagoonVents {
  anchorBases(blank: () => void, ground: (x: number, z: number) => LagoonSample, W: number): void;
  apply(x: number, z: number, out: LagoonSample): void;
  locate(sample: (x: number, z: number) => LagoonSample): LagoonLand["vents"];
}

/** Builds the volcanic vent cones for the lagoon landmark hexes. */
export function makeLagoonVents(
  specs: readonly LagoonConeSpec[],
  point: (ref: FramePointRef) => readonly [number, number],
  seed: number,
): LagoonVents {
  const cones: PlacedCone[] = specs.map((c, i) => {
    const [x, z] = point(c.at);
    const lean: readonly [number, number] = c.lean ?? [0, 0];
    return {
      ...c,
      x,
      z,
      lean,
      base: c.foot ?? null,
      cone: makeVent({
        seed: seed + i * 17,
        height: c.height,
        radius: c.radius,
        lean,
        ...(c.ribs !== undefined ? { ribs: c.ribs } : {}),
        ...(c.swell !== undefined ? { swell: c.swell } : {}),
      }),
    };
  });

  const vent: VentRise = { rise: 0, near: 0, mouth: 0 };
  const coneRise = (c: PlacedCone, x: number, z: number): number => {
    if (Math.abs(x - c.x) > c.radius * 1.5 || Math.abs(z - c.z) > c.radius * 1.5) return 0;
    const v = c.cone(x - c.x, z - c.z);
    vent.near = Math.max(vent.near, v.near);
    vent.mouth = Math.max(vent.mouth, v.mouth);
    vent.rise = Math.max(vent.rise, v.rise);
    return v.rise;
  };

  return {
    anchorBases(blank, ground, W) {
      for (const c of cones) {
        if (c.base == null) {
          let low = Infinity;
          for (let i = 0; i < 16; i++) {
            blank();
            low = Math.min(low, ground(c.x + Math.cos(i * 0.3927) * c.radius * 1.05, c.z + Math.sin(i * 0.3927) * c.radius * 1.05).y);
          }
          c.base = Math.max(low, W - 0.4) - 0.04;
        }
      }
    },
    apply(x, z, out) {
      vent.near = vent.mouth = vent.rise = 0;
      for (const c of cones) {
        const rise = coneRise(c, x, z);
        if (rise <= 0) continue;
        const y = (c.base as number) + rise;
        if (y > out.y) {
          out.y = y;
          if (y > out.level) {
            out.pool = -1;
            out.level = -Infinity;
          }
          out.tread = out.lip = out.riser = 0;
        }
      }
      out.cone = vent.near;
      out.mouth = vent.mouth;
      out.rise = vent.rise;
    },
    locate(sample) {
      return cones.map((c) => {
        const tx = c.x + c.lean[0];
        const tz = c.z + c.lean[1];
        let best = { x: tx, z: tz, m: -1, y: 0 };
        let top = -Infinity;
        for (let j = -6; j <= 6; j++) {
          for (let i = -6; i <= 6; i++) {
            const x = tx + i * 0.05 * c.radius;
            const z = tz + j * 0.05 * c.radius;
            const s = sample(x, z);
            if (s.mouth > best.m) best = { x, z, m: s.mouth, y: s.y };
            top = Math.max(top, s.y);
          }
        }
        return { name: c.name, x: best.x, z: best.z, y: best.y, top, steam: c.steam ?? 1, radius: c.radius, height: c.height };
      });
    },
  };
}
