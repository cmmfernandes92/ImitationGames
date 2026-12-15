import * as THREE from "three";
import { makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";

/** Options for `rockShape`. */
export interface RockOptions {
  readonly seed?: number;
  /** Icosahedron subdivision detail. */
  readonly detail?: number;
  /** Number of flat cleavage planes sliced off the boulder. */
  readonly cuts?: number;
  /** Noise displacement amplitude before slicing. */
  readonly rough?: number;
  /** Range `[min, max]` of cleavage plane distances from origin (1 takes nothing). */
  readonly keep?: readonly [number, number];
  /** Vertical sink offset before scaling. */
  readonly sink?: number;
}

const _p = new THREE.Vector3(), _n = new THREE.Vector3();

/** Faceted boulder about 1 m across sitting on `y = 0`, with `position` and `normal` (ready for `paintGeometry`). */
export function rockShape({ seed = 1, detail = 3, cuts = 9, rough = 0.16, keep = [0.52, 0.86], sink = 0.06 }: RockOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 2654435 + 17), N = makeNoise(seed + 300);
  const g = new THREE.IcosahedronGeometry(1, detail), pos = g.getAttribute("position");
  const planes = Array.from({ length: cuts }, () => {
    _n.set(range(r, -1, 1), range(r, -0.25, 1), range(r, -1, 1)).normalize();
    return { x: _n.x, y: _n.y, z: _n.z, d: range(r, keep[0], keep[1]) };
  });
  planes.push({ x: 0, y: -1, z: 0, d: 0.36 });
  for (let i = 0; i < pos.count; i++) {
    _p.fromBufferAttribute(pos, i);
    _p.multiplyScalar(1 + rough * (N.fbm(_p.x * 1.6 + _p.y * 1.1, _p.z * 1.6 - _p.y * 0.8, 3) + 0.5 * N.fbm(_p.x * 4.1 - _p.y * 2.3, _p.z * 4.1 + _p.y * 1.9, 2)));
    for (const c of planes) {
      const over = _p.x * c.x + _p.y * c.y + _p.z * c.z - c.d;
      if (over > 0) { _p.x -= c.x * over; _p.y -= c.y * over; _p.z -= c.z * over; }
    }
    pos.setXYZ(i, _p.x * 0.58, (_p.y + 0.36 - sink) * 0.58, _p.z * 0.58);
  }
  g.computeVertexNormals();
  g.deleteAttribute("uv");
  return g;
}
