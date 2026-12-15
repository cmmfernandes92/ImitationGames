import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace } from "./kit.ts";

/** Tabletop ruins landmark: pale stone columns, fallen blocks, central arches, and corner towers. */

export interface RuinsOptions extends LandmarkOptions {
  readonly stone?: string;
}

export const RUINS_DEFAULTS = { stone: "#d6ccb6" } as const;

/** Builds the tabletop ruins sector landmark. */
export function makeRuins(options: RuinsOptions): Landmark {
  const O = { ...RUINS_DEFAULTS, ...options };
  const K = makeKit(O);
  const column = (p: LandmarkPlace, h: number): void => {
    K.add("block", "stone", p, 0, [0.0085, 0.004, 0.0085], K.r());
    K.add("post6", "stone", p, 0.004, [0.0058, h - 0.004, 0.0058]);
  };
  const block = (p: LandmarkPlace, long = K.range(0.008, 0.012)): void => K.add("block", "stone", p, 0, [long, K.range(0.005, 0.008), long * 0.55], K.r() * 3.14);
  const arch = (a: LandmarkPlace, b: LandmarkPlace, h: number): void => {
    column(a, h);
    column(b, h);
    K.add("block", "stone", K.mid(a, b), h, [Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.008, 0.008, 0.007], K.facing(a, b));
  };
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        block(c.at(K.range(0.77, 0.83), K.range(-0.18, 0.18)));
        continue;
      }
      if (c.i === 0) {
        const p = c.at(0.8);
        for (let n = 0; n < 3; n++) K.add("block", "stone", p, n * 0.019, [0.0105 - n * 0.001, 0.019, 0.0105 - n * 0.001], 0.3 + n * 0.12);
        column(c.at(0.74, 0.25), K.range(0.016, 0.024));
        continue;
      }
      column(c.at(0.82, 0.03), K.range(0.026, 0.036));
      block(c.at(0.74, c.i === 1 ? -0.1 : 0.1));
    }
    const odd = K.chance(0.5) ? 1 : 0;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (!landmark) {
        if (s.k % 2 === odd) {
          block(s.at(0.01, a));
          if (K.chance(0.5)) column(s.at(0.028, a + 2.4), K.range(0.01, 0.016));
        }
        continue;
      }
      if (s.k === 0) {
        arch(s.at(0.023, 1.5708), s.at(0.023, -1.5708), 0.05);
        block(s.at(0.034, 3.1));
        continue;
      }
      if (s.o > 0) {
        column(s.at(0.012, a), K.range(0.028, 0.044));
        column(s.at(0.03, a + 2.2), K.range(0.012, 0.02));
        block(s.at(0.03, a - 2.2));
      } else {
        column(s.at(0.012, a), K.range(0.012, 0.022));
        block(s.at(0.028, a + 2.4));
        if (K.chance(0.6)) block(s.at(0.032, a - 2.0), 0.007);
      }
    }
  });
  return K.build({ stone: { color: O.stone, rough: 0.55, coat: 0.15 } }, "landmark-ruins");
}
