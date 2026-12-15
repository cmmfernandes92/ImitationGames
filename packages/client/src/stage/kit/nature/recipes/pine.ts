import * as THREE from "three";
import { makeNoise, type Noise } from "../../land/recipes/noise.ts";
import { range, rng, type Random } from "../../rng.ts";
import { archStrip, emptyStrip, stripGeometry } from "./strip.ts";

/** Options for `pineTrunk`. Lengths in metres. */
export interface PineTrunkOptions {
  readonly seed?: number;
  readonly height?: number;
  /** Trunk radius above root flare, metres. */
  readonly girth?: number;
}

/** Options for `pineShape`. Lengths in metres. */
export interface PineOptions extends PineTrunkOptions {
  /** Crown start as a fraction of total height, 0–1. */
  readonly crown?: number;
  /** Longest lower bough length, metres. */
  readonly reach?: number;
}

/** Pine trunk geometry and centreline query `(y) => [x, z]`. */
export interface PineTrunkResult {
  readonly trunk: THREE.BufferGeometry;
  readonly centre: (y: number) => [number, number];
}

function trunkOf(r: Random, N: Noise, height: number, girth: number): PineTrunkResult {
  const leanX = range(r, -0.025, 0.025), leanZ = range(r, -0.025, 0.025), wave = r() * 6.28;
  const centre = (y: number): [number, number] => [leanX * y + 0.1 * Math.sin(y * 0.33 + wave), leanZ * y + 0.1 * Math.cos(y * 0.29 + wave)];

  const SIDES = 16, levels = [-0.5, -0.15, 0, 0.1, 0.22, 0.4, 0.65, 1, 1.5, 2.3];
  for (let y = 3.5; y < height - 0.5; y += 1.5) levels.push(y);
  levels.push(height);
  const roots = Array.from({ length: 5 }, (_, i) => (i / 5) * 6.28 + range(r, -0.35, 0.35));
  const position: number[] = [], index: number[] = [];
  levels.forEach((y, i) => {
    const [cx, cz] = centre(Math.max(y, 0)), up = Math.max(y, 0), taper = 1 - 0.82 * Math.pow(up / height, 0.85);
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * 6.28;
      let root = 0;
      for (const at of roots) { const c = Math.cos(a - at); if (c > 0) root = Math.max(root, c * c * c * c); }
      const flare = girth * 1.35 * Math.exp(-up / 0.4) * (0.2 + 1.0 * root) * (y < 0 ? 1.3 : 1);
      const rad = (girth * taper + flare) * (1 + 0.07 * N.fbm(Math.cos(a) * 2 + y * 0.7, Math.sin(a) * 2 - y * 0.5, 2));
      position.push(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad);
    }
    if (i > 0) {
      for (let j = 0; j < SIDES; j++) {
        const a = (i - 1) * SIDES + j, b = (i - 1) * SIDES + ((j + 1) % SIDES), c = a + SIDES, d = b + SIDES;
        index.push(a, c, b, b, c, d);
      }
    }
  });
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  trunk.setIndex(index);
  trunk.computeVertexNormals();
  return { trunk, centre };
}

/** Root-flared pine trunk standing on `y = 0` with `position` and `normal`, plus its centreline `(y) => [x, z]`. */
export function pineTrunk({ seed = 1, height = 13, girth = 0.42 }: PineTrunkOptions = {}): PineTrunkResult {
  return trunkOf(rng(seed * 389 + 3), makeNoise(seed + 700), height, girth);
}

/** Pine trunk and tiered arching bough strips (`boughs` wears `leafMaterial` with `boughTexture`). */
export function pineShape({ seed = 1, height = 13, girth = 0.42, crown = 0.36, reach = 3.4 }: PineOptions = {}): { trunk: THREE.BufferGeometry; boughs: THREE.BufferGeometry } {
  const r = rng(seed * 389 + 3), N = makeNoise(seed + 700);
  const { trunk, centre } = trunkOf(r, N, height, girth);

  const out = emptyStrip(), from = height * crown;
  for (let y = from; y < height * 0.96; y += range(r, 0.3, 0.45)) {
    const t = (y - from) / (height - from), n = t < 0.8 ? 7 + Math.floor(r() * 3) : 5, spin = r() * 6.28, [cx, cz] = centre(y);
    const longest = reach * (1 - Math.pow(t, 1.3)) + 0.5;
    for (let b = 0; b < n; b++) {
      const long = longest * range(r, 0.7, 1.1);
      archStrip(out, {
        at: [cx, y + range(r, -0.15, 0.15), cz], turn: spin + (b / n) * 6.28 + range(r, -0.25, 0.25), length: long, width: Math.min(1.25, long * range(r, 0.42, 0.55)),
        pitch: [range(r, 0, 0.3) + 0.5 * t, range(r, -0.75, -0.4) * (1 - t) + 0.35 * t], segments: 4, fold: 0.06, ease: 1,
      });
    }
  }
  const [tx, tz] = centre(height * 0.95);
  for (let b = 0; b < 4; b++) archStrip(out, { at: [tx, height * 0.95, tz], turn: b * 1.571 + 0.4, length: 1.1, width: 0.6, pitch: [1.25, 1.0], segments: 2, fold: 0, ease: 1 });
  return { trunk, boughs: stripGeometry(out) };
}
