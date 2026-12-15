import * as THREE from "three";
import { makeVent, type VentOptions } from "../../land/recipes/vents.ts";

/** Options for `ventShape`: mesh resolution, sink depth, plus all `makeVent` cone options. */
export interface VentShapeOptions extends VentOptions {
  readonly rings?: number;
  readonly spokes?: number;
  /** How far the skirt sinks below `y = 0`, metres. */
  readonly sink?: number;
}

/** Standalone sinter vent geometry, its mouth floor `[x, y, z]`, and its rim height `top` (metres). */
export interface VentShapeResult {
  readonly geometry: THREE.BufferGeometry;
  readonly mouth: [number, number, number];
  readonly top: number;
}

/** Standalone sinter vent cone built over `makeVent`, with smooth normals ready for `paintGeometry`. */
export function ventShape({ seed = 1, radius = 0.5, height = 0.4, rings = 16, spokes = 40, sink = 0.07, ...rest }: VentShapeOptions = {}): VentShapeResult {
  const vent = makeVent({ seed, radius, height, tread: Math.max(0.05, height / 7), ...rest });
  const position: number[] = [0, 0, 0], index: number[] = [];
  const mouth: [number, number, number] = [0, -Infinity, 0];
  let top = 0, deepest = 0;
  const rise = (x: number, z: number, t: number): number => {
    const v = vent(x, z), y = v.rise - sink * t * t * t;
    if (v.mouth > deepest) { deepest = v.mouth; mouth[0] = x; mouth[1] = y; mouth[2] = z; }
    top = Math.max(top, y);
    return y;
  };
  for (let i = 1; i <= rings; i++) {
    const t = Math.pow(i / rings, 1.35);
    for (let j = 0; j < spokes; j++) {
      const a = (j / spokes) * Math.PI * 2, x = Math.cos(a) * radius * 1.04 * t, z = Math.sin(a) * radius * 1.04 * t;
      position.push(x, rise(x, z, t), z);
    }
  }
  position[1] = rise(0, 0, 0);
  const at = (i: number, j: number): number => 1 + (i - 1) * spokes + (j % spokes);
  for (let j = 0; j < spokes; j++) index.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings; i++) for (let j = 0; j < spokes; j++) index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, mouth, top };
}
