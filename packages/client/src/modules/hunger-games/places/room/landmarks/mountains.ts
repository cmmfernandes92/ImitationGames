import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace } from "./kit.ts";

/** Tabletop mountains landmark: faceted grey-brown stone peaks with white snow caps and lower boulders. */

export interface MountainsOptions extends LandmarkOptions {
  readonly rock?: string;
  readonly snow?: string;
}

export const MOUNTAINS_DEFAULTS = { rock: "#9a8d7e", snow: "#f1efe9" } as const;

/** Builds the tabletop mountains sector landmark. */
export function makeMountains(options: MountainsOptions): Landmark {
  const O = { ...MOUNTAINS_DEFAULTS, ...options };
  const K = makeKit(O);
  const peak = (p: LandmarkPlace, h: number, w: number, cap = h > 0.034): void => {
    const turn = K.r() * 6.28;
    K.add("cone5", "rock", p, 0, [w, h, w], turn);
    if (cap) K.add("cone5", "snow", p, h * 0.66, [w * 0.36, h * 0.345, w * 0.36], turn);
  };
  const boulder = (p: LandmarkPlace, h = K.range(0.009, 0.017)): void => K.add("cone4", "rock", p, 0, [h * 0.85, h, h * 0.85], K.r() * 6.28);
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        boulder(c.at(K.range(0.77, 0.84), K.range(-0.2, 0.2)));
        continue;
      }
      peak(c.at(0.81, 0.02), c.i === 0 ? 0.052 : K.range(0.034, 0.044), c.i === 0 ? 0.022 : 0.019);
      peak(c.at(0.75, c.i === 2 ? -0.2 : 0.2), K.range(0.024, 0.032), 0.015);
    }
    const low = Math.floor(K.r() * 6) + 1;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (!landmark) {
        if (s.k === low) peak(s.at(0.008, a), K.range(0.024, 0.03), 0.014, false);
        else if (K.chance(0.7)) {
          boulder(s.at(0.012, a));
          if (K.chance(0.5)) boulder(s.at(0.03, a + 2.5), K.range(0.007, 0.011));
        }
        continue;
      }
      if (s.k === 0) {
        peak(s.at(0.004, a), 0.075, 0.03);
        peak(s.at(0.029, a + 2.2), 0.05, 0.021);
        peak(s.at(0.027, a - 2.0), 0.04, 0.019, false);
        continue;
      }
      const h = (0.016 + (0.034 * (s.o + 1)) / 2) * K.range(0.85, 1.1);
      peak(s.at(0.01, a), h, Math.min(0.023, h * 0.46));
      boulder(s.at(0.031, a + 2.6));
      if (K.chance(0.5)) boulder(s.at(0.03, a - 2.3), K.range(0.007, 0.011));
    }
  });
  return K.build({ rock: { color: O.rock, rough: 0.5, coat: 0.2 }, snow: { color: O.snow, rough: 0.3 } }, "landmark-mountains");
}
