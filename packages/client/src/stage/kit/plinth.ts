import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { makeStoneMaterial, STONES, type StoneRecipe } from "./stone.ts";
import { rng } from "./rng.ts";

/* ------------------------------------------------------------------ *
 * A rough-hewn stone drum: a low cylinder knocked about by noise, with
 * chipped edges and a slightly dished, uneven top. Same procedural
 * stone shader as the orbs, so it inherits pits and cracks for free.
 * An orb's stand.
 * ------------------------------------------------------------------ */

/** Seeded 3D value noise, −1..1. */
function valueNoise3(seed: number): (x: number, y: number, z: number) => number {
  const r = rng(seed);
  const perm = Uint8Array.from({ length: 512 }, (_, i) => i & 255);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const a = perm[i] as number;
    perm[i] = perm[j] as number;
    perm[j] = a;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i] as number;
  const val = Float32Array.from({ length: 256 }, () => r() * 2 - 1);
  const s = (t: number) => t * t * (3 - 2 * t);
  const p = (i: number) => perm[i] as number;
  const at = (x: number, y: number, z: number) => val[p(p(p(x & 255) + (y & 255)) + (z & 255))] as number;
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = s(x - xi), v = s(y - yi), w = s(z - zi);
    return l(
      l(l(at(xi, yi, zi), at(xi + 1, yi, zi), u), l(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u), v),
      l(l(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u), l(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u), v),
      w,
    );
  };
}

export interface PlinthOptions {
  readonly radius?: number;
  readonly height?: number;
  readonly seed?: number;
  readonly stone?: StoneRecipe;
}

/** → the drum, standing on y = 0; `userData.top` is the height of its top. */
export function makePlinth({ radius = 1.1, height = 0.55, seed = 4, stone = STONES.plinth }: PlinthOptions = {}): THREE.Mesh {
  // profile: dished top in rings (no triangle fan to pinch), a worn lip, then a slightly flared side
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) prof.push(new THREE.Vector2(radius * 0.94 * (i / 10), height - 0.012 * (1 - (i / 10) ** 2)));
  prof.push(new THREE.Vector2(radius * 0.985, height - 0.015), new THREE.Vector2(radius, height - 0.045));
  for (let i = 1; i <= 8; i++) prof.push(new THREE.Vector2(radius * (1 + 0.04 * (i / 8)), (height - 0.045) * (1 - i / 8)));
  const lathe: THREE.BufferGeometry = new THREE.LatheGeometry(prof.reverse(), 96);
  lathe.deleteAttribute("normal");
  lathe.deleteAttribute("uv");
  const geo = mergeVertices(lathe, 1e-4); // weld the lathe seam and the pole
  const nz = valueNoise3(seed);
  const p = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const rr = Math.hypot(v.x, v.z), a = Math.atan2(v.z, v.x);
    const k = 2.2;
    const big = nz(v.x * k, v.y * k, v.z * k), small = nz(v.x * 7 + 9, v.y * 7, v.z * 7);
    const rim = THREE.MathUtils.smoothstep(rr / radius, 0.8, 1.0) * THREE.MathUtils.smoothstep(v.y / height, 0.6, 1.0);
    // sides bulge and dent; the top lip breaks away in chips
    const out = (big * 0.04 + small * 0.015) * Math.min(1, (rr / radius) * 2);
    if (rr > 1e-3) {
      v.x += (v.x / rr) * out * radius;
      v.z += (v.z / rr) * out * radius;
    }
    if (v.y > 1e-3) v.y += (big * 0.012 + small * 0.006) * (v.y / height) - rim * (Math.max(0, nz(Math.cos(a) * 3, Math.sin(a) * 3, 4)) * 0.08 + Math.max(0, small) * 0.04);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, makeStoneMaterial(stone));
  m.castShadow = m.receiveShadow = true;
  m.name = "plinth";
  m.userData.top = height;
  return m;
}
