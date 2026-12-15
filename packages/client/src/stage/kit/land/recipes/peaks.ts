import { range, rng } from "../../rng.ts";

/**
 * Peaks and arêtes: a mountain as rock breaks, in a few great flat faces meeting in sharp ridges. It is what is left
 * under a handful of tilted planes laid against one summit (a peak) or one crest (an arête). No three.js.
 */

/** At a point: how high the rock stands (metres), and how near a ridge it is (1 on one, 0 in the middle of a face). One answer, reused. */
export interface Rise { rise: number; ridge: number }

/** A peak's shape. */
export interface PeakOptions {
  readonly seed?: number;
  /** Metres. */
  readonly height?: number;
  /** Of its foot, about, metres. */
  readonly radius?: number;
  readonly faces?: number;
  /** Metres of scree banked against its foot. */
  readonly skirt?: number;
  /**
   * Its faces said one by one instead of drawn by lot: [bearing, fall], the way each looks in degrees clockwise from
   * north (north is −z) and the metres it falls in every metre. `radius` and `faces` are then unused.
   */
  readonly planes?: readonly (readonly [number, number])[] | null;
}

/** A peak: (dx, dz) from its summit → its rise there. */
export function makePeak({ seed = 1, height = 1, radius = 1, faces = 6, skirt = 0, planes: said = null }: PeakOptions = {}): (dx: number, dz: number) => Rise {
  const r = rng(seed * 4409 + 11), turn = r() * 6.28, steep = height / radius;
  const planes: (readonly [number, number])[] = said
    ? said.map(([bearing, fall]) => { const a = (bearing * Math.PI) / 180; return [Math.sin(a) * fall, -Math.cos(a) * fall] as const; })
    : Array.from({ length: faces }, (_, i) => {
      const a = turn + (i / faces) * 6.28 + range(r, -0.3, 0.3), s = steep * range(r, 0.75, 1.5);
      return [Math.cos(a) * s, Math.sin(a) * s] as const;
    });
  const out: Rise = { rise: 0, ridge: 0 };
  return (dx, dz) => {
    let first = -Infinity, second = -Infinity;
    for (const [px, pz] of planes) {
      const v = px * dx + pz * dz;
      if (v > first) { second = first; first = v; } else if (v > second) second = v;
    }
    const top = height - first;
    out.rise = top > 0 ? top + skirt : skirt > 0 ? skirt * Math.exp(top / (skirt * 2.5)) : 0;   // below its foot the scree thins away
    out.ridge = Math.exp(-(first - second) / (0.12 * height));
    return out;
  };
}

/** An arête's crest and flanks. */
export interface AreteOptions {
  /** [x, z, height]: the crest runs from one to the other, level or falling. */
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  /** [left, right]: metres each flank falls in every metre, left and right of the way from `from` to `to`. */
  readonly flanks?: readonly [number, number];
  /** [at from, at to]: the same for the end faces. */
  readonly ends?: readonly [number, number];
  readonly skirt?: number;
}

/** An arête: a ridge under two flanks and an end face at either end. (x, z) → its rise at that point. */
export function makeArete({ from, to, flanks = [1.5, 1.5], ends = [2, 2], skirt = 0 }: AreteOptions): (x: number, z: number) => Rise {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1e-6, ux = (to[0] - from[0]) / length, uz = (to[1] - from[1]) / length;
  const fall = (from[2] - to[2]) / length, tall = Math.max(from[2], to[2]);
  const out: Rise = { rise: 0, ridge: 0 };
  return (x, z) => {
    const dx = x - from[0], dz = z - from[1], along = dx * ux + dz * uz, across = dx * uz - dz * ux, crest = from[2] - fall * along;
    // the four planes it lies under: the two flanks, and the two end faces
    const a = crest - flanks[0] * across, b = crest + flanks[1] * across, c = from[2] + ends[0] * along, d = to[2] - ends[1] * (along - length);
    let first = Math.min(a, b), second = Math.max(a, b);
    if (c < first) { second = first; first = c; } else if (c < second) second = c;
    if (d < first) { second = first; first = d; } else if (d < second) second = d;
    out.rise = first > 0 ? first + skirt : skirt > 0 ? skirt * Math.exp(first / (skirt * 2.5)) : 0;
    out.ridge = Math.exp(-(second - first) / (0.12 * tall));
    return out;
  };
}
