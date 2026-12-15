import * as THREE from "three";
import { makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";

/** Fallen logs and broken tree stumps, with `position` and `normal` ready for `paintGeometry`. */

type Vec3 = readonly [number, number, number];

interface MeshBuffers {
  readonly position: number[];
  readonly index: number[];
}

/** Options for `logShape`. Lengths in metres. */
export interface LogOptions {
  readonly seed?: number;
  readonly length?: number;
  /** Butt radius, metres. */
  readonly girth?: number;
  /** Tip radius as a share of butt radius. */
  readonly taper?: number;
  /** Settling depth into the ground as a share of diameter. */
  readonly sink?: number;
  readonly sides?: number;
  /** Number of broken bough stubs along the upper side. */
  readonly stubs?: number;
  /** Number of torn roots standing at the butt (0: cut/snapped butt, no root clod). */
  readonly roots?: number;
  /** Whether the far end is torn and jagged. */
  readonly snapped?: boolean;
}

/** Fallen log geometry and optional upturned earth clod around its roots (`null` when `roots === 0`). */
export interface LogResult {
  readonly wood: THREE.BufferGeometry;
  readonly clod: THREE.BufferGeometry | null;
}

/** Options for `stumpShape`. Lengths in metres. */
export interface StumpOptions {
  readonly seed?: number;
  readonly girth?: number;
  readonly height?: number;
  readonly sides?: number;
}

function tube(out: MeshBuffers, { from, dir, bend = [0, 0, 0], length, radius, sides = 6, steps = 2 }: {
  from: Vec3; dir: Vec3; bend?: Vec3; length: number; radius: readonly [number, number]; sides?: number; steps?: number;
}): MeshBuffers {
  const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize(), b = new THREE.Vector3(bend[0], bend[1], bend[2]), at = new THREE.Vector3(from[0], from[1], from[2]);
  const side = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3();
  const base = out.position.length / 3;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, r = radius[0] + (radius[1] - radius[0]) * t;
    side.crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    up.crossVectors(side, d).normalize();
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      p.copy(at).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      out.position.push(p.x, p.y, p.z);
    }
    if (s > 0) {
      for (let j = 0; j < sides; j++) {
        const a = base + (s - 1) * sides + j, c = base + (s - 1) * sides + ((j + 1) % sides);
        out.index.push(a, a + sides, c, c, a + sides, c + sides);
      }
    }
    at.addScaledVector(d, length / steps);
    d.addScaledVector(b, 1 / steps).normalize();
  }
  const tip = out.position.length / 3, last = base + steps * sides;
  at.addScaledVector(d, -length / steps * 0.6);
  out.position.push(at.x, at.y, at.z);
  for (let j = 0; j < sides; j++) out.index.push(last + j, tip, last + ((j + 1) % sides));
  return out;
}

function finish(out: MeshBuffers): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setIndex(out.index);
  g.computeVertexNormals();
  return g;
}

/** Fallen log lying on `y = 0` along `+x` with its butt at the origin, plus optional upturned root clod. */
export function logShape({ seed = 1, length = 8, girth = 0.5, taper = 0.55, sink = 0.2, sides = 18, stubs = 6, roots = 0, snapped = true }: LogOptions = {}): LogResult {
  const r = rng(seed * 577 + 11), N = makeNoise(seed + 500);
  const out: MeshBuffers = { position: [], index: [] };
  const rings = Math.max(4, Math.ceil(length / 0.32));
  const radiusAt = (t: number): number => girth * (1 - (1 - taper) * t) * (1 + 0.07 * N.fbm(t * 6.1, 2.7, 2)) * (1 + (roots ? 0.35 : 0.12) * Math.exp(-t * length / 0.5));
  const axisAt = (t: number): number => radiusAt(t) * (1 - 2 * sink) + 0.035 * Math.sin(t * 5.3 + seed);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, rad = radiusAt(t), y = axisAt(t), z = 0.05 * Math.sin(t * 3.7 + seed * 1.7);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const ridge = 1 + 0.06 * N.fbm(Math.cos(a) * 2.2 + t * length * 0.5, Math.sin(a) * 2.2 - t * length * 0.3, 2);
      const torn = snapped && i >= rings - 1 ? (i === rings ? range(r, -0.1, 0.55) : range(r, -0.05, 0.1)) * girth : 0;
      out.position.push(t * length + torn, y + Math.cos(a) * rad * ridge, z + Math.sin(a) * rad * ridge);
    }
    if (i > 0) {
      for (let j = 0; j < sides; j++) {
        const a = (i - 1) * sides + j, b = (i - 1) * sides + ((j + 1) % sides);
        out.index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  const cap = (ring: number, x: number, y: number, flip: boolean): void => {
    const c = out.position.length / 3;
    out.position.push(x, y, 0);
    for (let j = 0; j < sides; j++) { const a = ring * sides + j, b = ring * sides + ((j + 1) % sides); out.index.push(...(flip ? [c, b, a] : [c, a, b])); }
  };
  cap(0, roots ? -0.25 * girth : 0.03, axisAt(0), true);
  cap(rings, length - (snapped ? 0.2 * girth : 0), axisAt(1), false);

  for (let s = 0; s < stubs; s++) {
    const t = range(r, 0.3, 0.97), a = range(r, -1.5, 1.5), rad = radiusAt(t), big = girth * (1 - 0.5 * t);
    const from: Vec3 = [t * length, axisAt(t) + Math.cos(a) * rad * 0.8, Math.sin(a) * rad * 0.8];
    tube(out, { from, dir: [0.55, Math.cos(a), Math.sin(a)], bend: [range(r, -0.2, 0.3), range(r, -0.3, 0.1), range(r, -0.3, 0.3)], length: range(r, 0.35, 1.0) * (0.6 + big), radius: [big * range(r, 0.13, 0.22), big * 0.05], sides: 6, steps: 2 });
  }
  let clod: THREE.BufferGeometry | null = null;
  if (roots) {
    const reach = girth * 1.9, y0 = axisAt(0);
    for (let k = 0; k < roots; k++) {
      const a = (k / roots) * Math.PI * 2 + range(r, -0.25, 0.25), long = reach * range(r, 0.75, 1.12);
      if (y0 + Math.cos(a) * long < -0.25) continue;
      tube(out, { from: [0.05, y0, 0], dir: [-0.22, Math.cos(a), Math.sin(a)], bend: [range(r, -0.5, -0.1), range(r, -0.15, 0.15), range(r, -0.15, 0.15)], length: long, radius: [girth * range(r, 0.26, 0.36), girth * 0.045], sides: 7, steps: 3 });
    }
    const lump = new THREE.IcosahedronGeometry(1, 2), pos = lump.getAttribute("position"), p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const swell = 1 + 0.3 * N.fbm(p.y * 2.1 + 5, p.z * 2.1 + p.x, 3);
      pos.setXYZ(i, -0.12 * girth + p.x * girth * 0.5 * swell, y0 * 0.9 + p.y * reach * 0.78 * swell, p.z * reach * 0.8 * swell);
    }
    lump.computeVertexNormals();
    lump.deleteAttribute("uv");
    clod = lump;
  }
  return { wood: finish(out), clod };
}

/** Root-flared tree stump standing on `y = 0`, splintered and hollowed at the top. */
export function stumpShape({ seed = 1, girth = 0.4, height = 0.8, sides = 16 }: StumpOptions = {}): THREE.BufferGeometry {
  const r = rng(seed * 733 + 5), N = makeNoise(seed + 610);
  const out: MeshBuffers = { position: [], index: [] };
  const levels = [-0.45, -0.12, 0, 0.1, 0.24, 0.45, 0.75].filter((y) => y < height - 0.1);
  levels.push(height);
  const rootsAt = Array.from({ length: 5 }, (_, i) => (i / 5) * 6.28 + range(r, -0.35, 0.35));
  levels.forEach((y, i) => {
    const up = Math.max(y, 0), top = i === levels.length - 1;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * 6.28;
      let root = 0;
      for (const at of rootsAt) { const c = Math.cos(a - at); if (c > 0) root = Math.max(root, c * c * c * c); }
      const flare = girth * 1.35 * Math.exp(-up / 0.4) * (0.2 + root) * (y < 0 ? 1.3 : 1);
      const rad = (girth * (1 - 0.06 * up) + flare) * (1 + 0.07 * N.fbm(Math.cos(a) * 2 + y * 0.7, Math.sin(a) * 2 - y * 0.5, 2));
      out.position.push(Math.cos(a) * rad, top ? y + range(r, -0.3, 0.22) * height : y, Math.sin(a) * rad);
    }
    if (i > 0) {
      for (let j = 0; j < sides; j++) {
        const a = (i - 1) * sides + j, b = (i - 1) * sides + ((j + 1) % sides);
        out.index.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  });
  const c = out.position.length / 3, ring = (levels.length - 1) * sides;
  out.position.push(0, height * 0.62, 0);
  for (let j = 0; j < sides; j++) out.index.push(c, ring + ((j + 1) % sides), ring + j);
  return finish(out);
}
