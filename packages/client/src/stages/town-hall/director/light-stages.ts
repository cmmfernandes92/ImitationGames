/** The light of each layer of the space, 0..1, at one point of the fade from darkness. */
export interface LightStages {
  /** The columns of code and the shafts of light. */
  code: number;
  /** The lit haze at the edge of the space. */
  haze: number;
  ring: number;
  /** Architecture: everything that materialises. */
  matter: number;
  /** The whole picture. Exactly 0 in total darkness. */
  master: number;
}

const ramp = (lo: number, hi: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/**
 * The space does not fade in like a lamp on a dimmer. Out of total darkness
 * the code comes first, then the haze behind it, then the ring ignites, and
 * the matter is lit last. `light` 0 = total darkness, 1 = fully lit.
 */
export function lightStages(light: number): LightStages {
  return {
    code: ramp(0.0, 0.5, light),
    haze: ramp(0.15, 0.75, light),
    ring: ramp(0.38, 0.62, light),
    matter: ramp(0.5, 1.0, light),
    master: ramp(0.0, 0.04, light),
  };
}
