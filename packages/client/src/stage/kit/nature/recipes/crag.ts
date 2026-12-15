import * as THREE from "three";
import { makeNoise, smooth } from "../../land/recipes/noise.ts";
import { makePeak } from "../../land/recipes/peaks.ts";
import { range, rng } from "../../rng.ts";

/** Options for `cragShape`. Lengths in metres. */
export interface CragOptions {
  readonly seed?: number;
  readonly radius?: number;
  readonly height?: number;
  readonly summits?: number;
  /** Foot irregularity amplitude. */
  readonly ragged?: number;
  /** Ridged crease depth across faces, 0–1. */
  readonly crease?: number;
  readonly rings?: number;
  readonly spokes?: number;
  /** How far the skirt sinks below `y = 0`, metres. */
  readonly sink?: number;
}

/** Faceted living-rock outcrop built from peaked planes (`peaks.ts`), standing on `y = 0`. */
export function cragShape({ seed = 1, radius = 1, height = 1.2, summits = 2, ragged = 0.28, crease = 0.5, rings = 24, spokes = 52, sink = 0.2 }: CragOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 6007 + 3), N = makeNoise(seed + 900);
  const peaks = Array.from({ length: summits }, (_, i) => {
    const a = r() * Math.PI * 2, d = i === 0 ? radius * 0.08 : radius * range(r, 0.3, 0.55), share = i === 0 ? 1 : range(r, 0.45, 0.8);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d, at: makePeak({ seed: seed + i * 13, height: height * share, radius: radius * (i === 0 ? 0.85 : range(r, 0.45, 0.65)), faces: 5 }) };
  });
  const f = 1.6 / radius, position: number[] = [0, 0, 0], index: number[] = [];
  const rise = (x: number, z: number, t: number): number => {
    let e = 0;
    for (const p of peaks) e = Math.max(e, p.at(x - p.x, z - p.z).rise);
    return e * (1 + crease * (N.ridged(x * f + 3.1, z * f - 1.7, 4) - 0.45)) * smooth(1, 0.8, t) - sink * t * t;
  };
  position[1] = rise(0, 0, 0);
  for (let i = 1; i <= rings; i++) {
    const t = i / rings;
    for (let j = 0; j < spokes; j++) {
      const a = (j / spokes) * Math.PI * 2, reach = radius * 1.15 * (1 + ragged * N.fbm(Math.cos(a) * 1.3 + 7, Math.sin(a) * 1.3, 3)) * t;
      const x = Math.cos(a) * reach, z = Math.sin(a) * reach;
      position.push(x, rise(x, z, t), z);
    }
  }
  const at = (i: number, j: number): number => 1 + (i - 1) * spokes + (j % spokes);
  for (let j = 0; j < spokes; j++) index.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings; i++) {
    for (let j = 0; j < spokes; j++) index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  whole.setIndex(index);
  const g = whole.toNonIndexed();
  whole.dispose();
  g.computeVertexNormals();
  return g;
}
