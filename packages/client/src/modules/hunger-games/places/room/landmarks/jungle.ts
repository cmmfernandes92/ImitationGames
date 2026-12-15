import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace } from "./kit.ts";

/** Tabletop jungle landmark: rounded green-stone canopy crowns on bronze pins, bushes, and red blossoms. */

export interface JungleOptions extends LandmarkOptions {
  readonly crown?: string;
  readonly flower?: string;
  readonly pin?: string;
}

export const JUNGLE_DEFAULTS = { crown: "#3fb85a", flower: "#d8342c", pin: "#c0913c" } as const;

/** Builds the tabletop jungle sector landmark. */
export function makeJungle(options: JungleOptions): Landmark {
  const O = { ...JUNGLE_DEFAULTS, ...options };
  const K = makeKit(O);
  const tree = (p: LandmarkPlace, h: number, crown: number): void => {
    K.add("post6", "pin", p, 0, [crown * 0.16, h - crown * 1.4, crown * 0.16]);
    K.add("ball", "crown", p, h - crown * 2, [crown, crown, crown], K.r() * 6.28);
  };
  const bush = (p: LandmarkPlace, c = K.range(0.006, 0.0095)): void => K.add("ball", "crown", p, -c * 0.6, [c, c, c], K.r() * 6.28);
  const flower = (p: LandmarkPlace): void => K.add("ball", "flower", p, 0, [0.0034, 0.0034, 0.0034], K.r() * 6.28);
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        bush(c.at(K.range(0.77, 0.84), K.range(-0.2, 0.2)));
        if (K.chance(0.5)) flower(c.at(0.75, K.range(-0.2, 0.2)));
        continue;
      }
      if (c.i === 0) tree(c.at(0.82), 0.068, 0.017);
      else tree(c.at(0.83, 0.02), K.range(0.036, 0.044), 0.013);
      tree(c.at(0.75, c.i === 2 ? -0.2 : 0.21), K.range(0.028, 0.036), 0.011);
    }
    const odd = K.chance(0.5) ? 1 : 0;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (!landmark) {
        if (s.k === 0 || s.k % 2 === odd) {
          tree(s.at(0.01, a), K.range(0.022, 0.03), 0.0095);
          bush(s.at(0.03, a + 2.5));
        } else if (K.chance(0.6)) flower(s.at(0.015, a));
        continue;
      }
      tree(s.at(0.013, a), s.k ? K.range(0.028, 0.04) : 0.058, s.k ? K.range(0.01, 0.013) : 0.0155);
      tree(s.at(0.029, a + 2.3), K.range(0.022, 0.03), 0.0095);
      bush(s.at(0.031, a - 2.1));
      if (K.chance(0.6)) flower(s.at(0.036, a + 0.9));
    }
  });
  return K.build({ crown: { color: O.crown, rough: 0.22 }, flower: { color: O.flower, rough: 0.3 }, pin: { color: O.pin, rough: 0.32, metal: 0.9, coat: 0 } }, "landmark-jungle");
}
