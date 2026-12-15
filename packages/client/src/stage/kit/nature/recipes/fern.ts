import type * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { archStrip, emptyStrip, stripGeometry } from "./strip.ts";

/** Options for `fernShape`. Lengths in metres. */
export interface FernOptions {
  readonly seed?: number;
  readonly fronds?: number;
  readonly length?: number;
  readonly width?: number;
  /** Tip droop multiplier, 0–1.5. */
  readonly droop?: number;
}

/** Crown of arching fern fronds rooted at the origin, with `position`, `normal`, `uv` and `aBend`. */
export function fernShape({ seed = 1, fronds = 9, length = 0.8, width = 0.3, droop = 1 }: FernOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 131 + 9), out = emptyStrip();
  for (let f = 0; f < fronds; f++) {
    const long = length * range(r, 0.6, 1.1);
    archStrip(out, {
      at: [0, 0, 0], turn: (f / fronds) * Math.PI * 2 + range(r, -0.3, 0.3), length: long, width: width * (long / length) * range(r, 0.85, 1.15),
      pitch: [range(r, 0.8, 1.3), range(r, -0.6, -0.1) * droop], segments: 6, fold: 0.12,
    });
  }
  return stripGeometry(out);
}
