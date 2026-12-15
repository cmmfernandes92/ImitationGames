import { makeKit, type Landmark, type LandmarkOptions, type LandmarkPlace } from "./kit.ts";

/** Tabletop forest landmark: tiered hexagonal green-stone conifers on bronze pins. */

export interface ForestOptions extends LandmarkOptions {
  readonly stone?: string;
  readonly pin?: string;
  readonly tree?: readonly [number, number];
  readonly tall?: number;
  readonly sapling?: readonly [number, number];
  readonly slim?: number;
}

export const FOREST_DEFAULTS = {
  stone: "#4fc487",
  pin: "#c0913c",
  tree: [0.03, 0.04] as readonly [number, number],
  tall: 0.07,
  sapling: [0.017, 0.023] as readonly [number, number],
  slim: 0.27,
} as const;

/** Builds the tabletop forest sector landmark. */
export function makeForest(options: ForestOptions): Landmark {
  const O = { ...FOREST_DEFAULTS, ...options };
  const K = makeKit(O);
  const tree = (p: LandmarkPlace, height: number, tiers = 2, slim = O.slim): void => {
    const foot = height * 0.17;
    const wide = height * slim;
    const turn = K.r() * Math.PI;
    K.add("post6", "pin", p, 0, [wide * 0.17, foot * 1.25, wide * 0.17], turn);
    for (let k = 0; k < tiers; k++) {
      const y0 = foot + (height - foot) * (k / tiers) * 0.78;
      const y1 = k === tiers - 1 ? height : y0 + (height - y0) * 0.72;
      const w = wide * (1 - 0.26 * k);
      K.add("cone6", "stone", p, y0, [w, y1 - y0, w], turn + k * 0.52);
    }
  };
  const tall = (p: LandmarkPlace): void => tree(p, O.tall * K.range(0.96, 1.04), 3, O.slim * 0.72);
  K.each(({ landmark, corners, slots }) => {
    for (const c of corners) {
      if (!landmark) {
        tree(c.at(0.83), K.range(O.sapling[0], O.sapling[1]), 1);
        if (K.chance(0.6)) tree(c.at(0.76, K.chance(0.5) ? 0.19 : -0.19), K.range(O.sapling[0], O.sapling[1]), 1);
        continue;
      }
      if (c.i === 0) {
        tall(c.at(0.84));
        tree(c.at(0.75, 0.2), K.range(O.tree[0], O.tree[1]));
        tree(c.at(0.76, -0.19), K.range(O.tree[0], O.tree[1]));
        continue;
      }
      tree(c.at(0.84, 0.02), K.range(O.tree[0], O.tree[1]));
      tree(c.at(0.75, c.i === 1 ? 0.2 : -0.2), K.range(O.tree[0], O.tree[1]));
    }
    const odd = K.chance(0.5) ? 1 : 0;
    for (const s of slots) {
      const a = K.r() * 6.28;
      if (landmark) {
        tree(s.at(0.014, a), s.k ? K.range(O.tree[0], O.tree[1]) : K.range(0.042, 0.05), s.k ? 2 : 3);
        tree(s.at(0.028, a + 2.4), K.range(0.022, 0.03));
        if (K.chance(0.5)) tree(s.at(0.03, a - 2.2), K.range(O.sapling[0], O.sapling[1]), 1);
      } else if (s.k === 0 || s.k % 2 === odd) {
        tree(s.at(0.012, a), K.range(0.02, 0.03), s.k ? 1 : 2);
      }
    }
  });
  return K.build({ stone: { color: O.stone, rough: 0.22 }, pin: { color: O.pin, rough: 0.32, metal: 0.9, coat: 0 } }, "landmark-forest");
}
