import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace } from "./kit.ts";

/** Tabletop lagoon landmark: terraced turquoise pools, sulphur vents, and pale mineral crusts. */

export interface LagoonOptions extends LandmarkOptions {
  readonly vent?: string;
  readonly pool?: string;
  readonly crust?: string;
}

export const LAGOON_DEFAULTS = { vent: "#d8b648", pool: "#59cfc4", crust: "#e9dfb4" } as const;

/** Builds the tabletop lagoon sector landmark. */
export function makeLagoon(options: LagoonOptions): Landmark {
  const O = { ...LAGOON_DEFAULTS, ...options };
  const K = makeKit(O);
  const terrace = (p: LandmarkPlace, wide: number, steps = 2): number => {
    for (let n = 0; n < steps; n++) K.add("disc", "pool", p, n * 0.004, [wide * (1 - 0.3 * n), 0.004, wide * (1 - 0.3 * n)]);
    return steps * 0.004;
  };
  const vent = (p: LandmarkPlace, h: number, y = 0): void => K.add("stump6", "vent", p, y, [h * 0.36, h, h * 0.36], K.r() * 6.28);
  const crust = (p: LandmarkPlace, wide = K.range(0.009, 0.018)): void => K.add("disc", "crust", p, 0, [wide, 0.0015, wide * K.range(0.7, 1)], K.r() * 3.14);
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        crust(c.at(0.8, K.range(-0.15, 0.15)));
        continue;
      }
      const p = c.at(0.79, 0.02);
      vent(p, c.i === 0 ? 0.046 : K.range(0.026, 0.034), terrace(p, c.i === 0 ? 0.028 : 0.022));
      crust(c.at(0.74, c.i === 2 ? -0.22 : 0.22));
    }
    const one = Math.floor(K.r() * 6) + 1;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (!landmark) {
        if (s.k === one) vent(s.at(0.006, a), K.range(0.016, 0.022));
        else if (K.chance(0.75)) {
          crust(s.at(0.012, a));
          if (K.chance(0.6)) crust(s.at(0.03, a + 2.4));
        }
        continue;
      }
      if (s.k === 0) {
        vent(s.at(0), 0.036, terrace(s.at(0), 0.04, 3));
        crust(s.at(0.036, a));
        continue;
      }
      if (s.k % 2) {
        terrace(s.at(0.006, a), K.range(0.02, 0.027));
        crust(s.at(0.034, a + 2.6));
      } else {
        const p = s.at(0.008, a);
        vent(p, K.range(0.02, 0.032), terrace(p, 0.017, 1));
        crust(s.at(0.032, a + 2.2));
        crust(s.at(0.03, a - 2.0), 0.009);
      }
    }
  });
  return K.build({ vent: { color: O.vent, rough: 0.35 }, pool: { color: O.pool, rough: 0.08, coat: 1 }, crust: { color: O.crust, rough: 0.6, coat: 0.1 } }, "landmark-lagoon");
}
