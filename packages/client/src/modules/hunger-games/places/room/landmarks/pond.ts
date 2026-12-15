import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace, type LandmarkSlot } from "./kit.ts";

/** Tabletop pond landmark: polished blue pools bordered by reeds and low wide willows. */

export interface PondOptions extends LandmarkOptions {
  readonly water?: string;
  readonly reed?: string;
  readonly willow?: string;
  readonly pin?: string;
}

export const POND_DEFAULTS = { water: "#2b62a6", reed: "#b4cf68", willow: "#7ea84e", pin: "#c0913c" } as const;

/** Builds the tabletop pond sector landmark. */
export function makePond(options: PondOptions): Landmark {
  const O = { ...POND_DEFAULTS, ...options };
  const K = makeKit(O);
  const reed = (p: LandmarkPlace, tall: number): void => K.add("cone6", "reed", p, 0, [0.0028, tall * K.range(0.7, 1), 0.0028], K.r() * 6.28);
  const pool = (s: LandmarkSlot, d: number, a: number, wide: number, reeds: number, tall: number): void => {
    K.add("disc", "water", s.at(d, a), 0, [wide, 0.0025, wide]);
    for (let n = 0; n < reeds; n++) {
      const t = a + 1.2 + n * 0.5;
      K.add("cone6", "reed", K.near(s.at(d, a), Math.sin(t) * (wide + 0.003), Math.cos(t) * (wide + 0.003)), 0, [0.0028, tall * K.range(0.7, 1), 0.0028]);
    }
  };
  const willow = (p: LandmarkPlace, h = K.range(0.03, 0.04), c = K.range(0.012, 0.015)): void => {
    K.add("post6", "pin", p, 0, [c * 0.14, h - c * 1.1, c * 0.14]);
    K.add("ball", "willow", p, h - c * 1.5, [c, c * 0.75, c], K.r() * 6.28);
  };
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        reed(c.at(0.8, K.range(-0.15, 0.15)), 0.022);
        reed(c.at(0.82, K.range(-0.15, 0.15)), 0.018);
        continue;
      }
      if (c.i === 0) {
        K.add("disc", "water", c.at(0.77), 0, [0.026, 0.0025, 0.026]);
        for (let n = 0; n < 4; n++) reed(c.at(0.86, (n - 1.5) * 0.07), 0.05);
        continue;
      }
      willow(c.at(0.8, 0.03));
      reed(c.at(0.74, c.i === 1 ? 0.22 : -0.22), 0.028);
    }
    const wet = Math.floor(K.r() * 6) + 1;
    const tree = ((wet + 2) % 6) + 1;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (!landmark) {
        if (s.k === wet) pool(s, 0.004, a, 0.02, 2, 0.026);
        else if (s.k === tree) willow(s.at(0.008, a), K.range(0.026, 0.032), 0.011);
        else if (K.chance(0.5)) {
          reed(s.at(0.012, a), 0.02);
          reed(s.at(0.02, a + 1), 0.016);
        }
        continue;
      }
      if (s.k === 0) {
        pool(s, 0, a, 0.038, 5, 0.04);
        continue;
      }
      if (s.k % 2) pool(s, 0.006, a, K.range(0.018, 0.025), 3, 0.032);
      else {
        willow(s.at(0.01, a));
        reed(s.at(0.03, a + 2.3), 0.026);
        reed(s.at(0.034, a + 2.6), 0.02);
      }
    }
  });
  return K.build({ water: { color: O.water, rough: 0.05, coat: 1 }, reed: { color: O.reed, rough: 0.3 }, willow: { color: O.willow, rough: 0.25 }, pin: { color: O.pin, rough: 0.32, metal: 0.9, coat: 0 } }, "landmark-pond");
}
