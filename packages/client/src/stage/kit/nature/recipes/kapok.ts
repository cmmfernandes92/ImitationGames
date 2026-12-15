import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeNoise } from "../../land/recipes/noise.ts";
import { range, rng } from "../../rng.ts";
import { arc, emptyFoliage, emptyWood, foliageGeometry, hang, leafBlade, sweep, sweepWood, woodGeometry, type TileRect, type Vec3 } from "./foliage.ts";

/** Jungle canopy trees (kapok), understorey tree ferns and umbrella trees, hanging lianas, and surface roots. */

/** Crown dimensions for `kapokShape`. */
export interface KapokCrownOptions {
  readonly radius?: number;
  readonly bunches?: number;
  readonly leaves?: number;
  readonly size?: readonly [number, number];
}

/** Clearance query kind passed to `KapokOptions.open`. */
export type KapokClearanceKind = "bunch" | "leaf" | "strand";

/** Options for `kapokShape`. Lengths in metres, angles in radians. */
export interface KapokOptions {
  readonly tiles: { readonly umbrella: TileRect; readonly spray: TileRect; readonly vine: TileRect };
  readonly seed?: number;
  readonly height?: number;
  readonly girth?: number;
  readonly fins?: number;
  readonly reach?: number;
  readonly rise?: number;
  readonly crown?: KapokCrownOptions;
  readonly limbs?: number;
  readonly strands?: number;
  readonly bare?: number;
  readonly boughs?: readonly [number, number];
  readonly open?: (x: number, y: number, z: number, what: KapokClearanceKind) => number;
  /** Maximum radial distance a buttress fin may run along bearing `a` (radians), metres. */
  readonly allow?: (a: number) => number;
}

/** Built kapok tree parts, limb hold points, buttress bearings, and centreline query. */
export interface KapokResult {
  readonly trunk: THREE.BufferGeometry;
  readonly crown: THREE.BufferGeometry;
  readonly holds: [number, number, number][];
  readonly fins: { readonly a: number; readonly far: number }[];
  readonly centre: (y: number) => [number, number];
  readonly top: number;
}

/** Options for `treeFernShape`. Lengths in metres. */
export interface TreeFernOptions {
  readonly tiles: { readonly frond: TileRect };
  readonly seed?: number;
  readonly height?: number;
  readonly girth?: number;
  readonly fronds?: number;
  readonly length?: number;
}

/** Options for `umbrellaTreeShape`. Lengths in metres. */
export interface UmbrellaTreeOptions {
  readonly tiles: { readonly plain: TileRect; readonly umbrella: TileRect };
  readonly seed?: number;
  readonly height?: number;
  readonly girth?: number;
  readonly forks?: number;
  readonly leaves?: number;
  readonly size?: readonly [number, number];
  readonly open?: (x: number, y: number, z: number) => number;
}

/** Options for `lianaShape`. Lengths in metres. */
export interface LianaOptions {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly sag?: number;
  readonly girth?: number;
  readonly seed?: number;
  readonly sides?: number;
  readonly steps?: number;
}

/** Options for `rootShape`. Lengths in metres. */
export interface RootOptions {
  readonly path: readonly Vec3[];
  readonly girth?: readonly [number, number];
  readonly seed?: number;
  readonly sides?: number;
}

/** Buttressed jungle kapok tree (`trunk` + `crown`), limb holds for lianas/pitchers, and buttress fins. */
export function kapokShape({
  tiles, seed = 1, height = 11, girth = 0.45, fins = 5, reach = 1.2, rise = 1.7, crown = {}, limbs = 5,
  strands = 8, bare = 0.8, boughs = [0.8, 0.99], open = () => 1, allow = () => Infinity,
}: KapokOptions): KapokResult {
  const C = { radius: 3.2, bunches: 2, leaves: 7, size: [1.2, 1.9] as readonly [number, number], ...crown };
  const r = rng(seed * 389 + 3), N = makeNoise(seed + 700);
  const leanX = range(r, -0.03, 0.03), leanZ = range(r, -0.03, 0.03), wave = r() * 6.28;
  const centre = (y: number): [number, number] => [leanX * y + 0.16 * Math.sin(y * 0.31 + wave), leanZ * y + 0.16 * Math.cos(y * 0.27 + wave)];
  const top = height * 0.8;

  const levels = [-0.7, -0.25, 0, 0.14, 0.32, 0.55, 0.85, 1.2, 1.65, 2.2, 2.9, 3.8];
  for (let y = 5; y < top - 0.6; y += 1.5) levels.push(y);
  levels.push(top);
  const finAt = Array.from({ length: fins }, (_, i) => ({
    a: (i / fins) * 6.2832 + range(r, -0.35, 0.35), far: range(r, 0.5, 1.2), twist: range(r, -0.035, 0.035), tall: range(r, 0.6, 1.15),
  })).sort((p, q) => p.a - q.a);
  for (const f of finAt) { f.twist *= Math.min(1, reach / 1.2); f.far = Math.max(0.12, Math.min(f.far, (allow(f.a) - girth * 1.3) / reach)); }
  const OFF = [-0.3, -0.13, -0.045, 0, 0.045, 0.13, 0.3] as const, PART = [0.015, 0.27, 0.82, 1, 0.82, 0.27, 0.015] as const;
  type FinSpec = (typeof finAt)[number];
  const lay: { f: FinSpec; off: number; part: number }[] = [];
  finAt.forEach((f, i) => {
    const next = finAt[(i + 1) % fins] as FinSpec, gap = ((next.a - f.a + 6.2832 * 2) % 6.2832 || 6.2832) - 0.6, fill = Math.max(1, Math.round(gap / 0.36));
    OFF.forEach((off, m) => lay.push({ f, off, part: PART[m] as number }));
    for (let q = 1; q <= fill; q++) lay.push({ f, off: 0.3 + (gap * q) / (fill + 1), part: 0 });
  });
  const SIDES = lay.length, wood = emptyWood();
  levels.forEach((y, i) => {
    const [cx, cz] = centre(Math.max(y, 0)), up = Math.max(y, 0);
    const round = girth * (1 - 0.55 * Math.pow(up / height, 0.9)) * (1 + 0.22 * Math.exp(-up / 0.5));
    for (let j = 0; j < SIDES; j++) {
      const { f, off, part } = lay[j] as { f: FinSpec; off: number; part: number };
      const a = f.a + off + f.twist * Math.min(up, 3) * (part > 0 ? 1 : 0.5);
      const run = reach * f.far * (y < 0 ? 1.1 : Math.pow(Math.max(0, 1 - up / (rise * f.tall)), 1.7));
      const rad = round * (1 + 0.06 * N.fbm(Math.cos(a) * 2 + y * 0.6, Math.sin(a) * 2 - y * 0.4, 2)) + run * part * (1 + 0.12 * N.fbm(up * 1.3 + f.a * 7, f.a * 3, 2));
      wood.position.push(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad);
    }
    if (i > 0) for (let j = 0; j < SIDES; j++) { const a = (i - 1) * SIDES + j, b = (i - 1) * SIDES + ((j + 1) % SIDES); wood.index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  });
  {
    const [cx, cz] = centre(top), tip = wood.position.length / 3, last = (levels.length - 1) * SIDES;
    wood.position.push(cx, top + girth * 0.3, cz);
    for (let j = 0; j < SIDES; j++) wood.index.push(last + j, tip, last + ((j + 1) % SIDES));
  }

  // Plank-faceted buttresses below, smoothly blended into cylindrical normals above.
  const trunkWood = woodGeometry(wood).toNonIndexed();
  trunkWood.computeVertexNormals();
  {
    const p = trunkWood.getAttribute("position"), n = trunkWood.getAttribute("normal"), from = rise * 0.9, to = rise * 1.35;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), t = Math.min(1, Math.max(0, (y - from) / (to - from)));
      if (t <= 0) continue;
      const [cx, cz] = centre(y), dx = p.getX(i) - cx, dz = p.getZ(i) - cz, len = Math.hypot(dx, dz) || 1;
      const nx = n.getX(i) * (1 - t) + (dx / len) * t, ny = n.getY(i) * (1 - t), nz = n.getZ(i) * (1 - t) + (dz / len) * t, l2 = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(i, nx / l2, ny / l2, nz / l2);
    }
  }
  wood.position.length = 0; wood.index.length = 0;

  const leaves = emptyFoliage(), holds: [number, number, number][] = [];
  const bunch = (at: Vec3, big = 1): void => {
    const cAt = centre(at[1]);
    if (Math.hypot(at[0] - cAt[0], at[2] - cAt[1]) < bare || r() > open(at[0], at[1], at[2], "bunch")) return;
    const n = Math.round(C.leaves * range(r, 0.8, 1.2)), spin = r() * 6.28;
    for (let k = 0; k < n; k++) {
      const flat = k < 2, long = range(r, C.size[0], C.size[1]) * big * (flat ? 0.85 : 1), from = flat ? range(r, 0.05, 0.4) : range(r, -0.2, 0.95);
      const tone = range(r, 0.7, 1.1), warm = r() < 0.2 ? 1.25 : 1, turn = spin + k * 2.39996 + range(r, -0.3, 0.3), reachMid = long * 0.5 * Math.cos(from);
      if (!open(at[0] + Math.cos(turn) * reachMid, at[1], at[2] + Math.sin(turn) * reachMid, "leaf")) continue;
      leafBlade(leaves, {
        at: [at[0] + range(r, -0.25, 0.25), at[1] + range(r, -0.15, 0.3), at[2] + range(r, -0.25, 0.25)], turn, pitch: [from, from - range(r, 0.3, 0.9)], roll: range(r, -0.4, 0.4),
        length: long, width: long * (flat ? 1 : range(r, 0.78, 0.95)), back: flat ? long * 0.3 : 0, tile: flat ? tiles.umbrella : tiles.spray, cup: range(r, -0.04, 0.1), segments: 3, columns: 2,
        tint: [tone * warm, tone, tone * 0.9], bend: [0.25, 1],
      });
    }
  };
  const limb = (from: Vec3, turn: number, long: number, thick: number, pitch: readonly [number, number], depth: number): [number, number, number][] => {
    const path = arc(from, { turn, pitch, length: long, steps: 7, ease: 0.8 }).map(([x, y, z], i): [number, number, number] => [x + 0.12 * Math.sin(i * 1.7 + turn * 3) * (i / 7), y, z + 0.12 * Math.cos(i * 1.3 + turn * 2) * (i / 7)]);
    sweepWood(wood, { path, radius: (t) => thick * (1 - 0.82 * t), sides: depth ? 7 : 9, rough: (t, a) => 0.08 * N.fbm(a * 1.5 + t * 9, turn * 5, 2) });
    for (const t of [0.45, 0.7, 0.9]) holds.push(path[Math.round(t * 7)] as [number, number, number]);
    for (let b = 0; b < C.bunches; b++) bunch(path[Math.round((1 - 0.32 * b) * 7)] as Vec3, 1 - 0.12 * b);
    if (depth > 0) for (const side of [-1, 1]) if (r() < 0.85) limb(path[Math.round(range(r, 0.4, 0.62) * 7)] as Vec3, turn + side * range(r, 0.5, 1.0), long * range(r, 0.5, 0.68), thick * 0.5, [pitch[0] * range(r, 0.5, 0.9), range(r, -0.05, 0.35)], depth - 1);
    return path;
  };
  const spin = r() * 6.28;
  for (let i = 0; i < limbs; i++) {
    const low = limbs > 1 ? 1 - i / (limbs - 1) : 0, y = top * (boughs[0] + (boughs[1] - boughs[0]) * (1 - low) * range(r, 0.85, 1)), [cx, cz] = centre(y);
    limb([cx, y, cz], spin + i * 2.39996 + range(r, -0.35, 0.35), C.radius * range(r, 0.72, 1.0), girth * range(r, 0.3, 0.4) * (1 - 0.3 * low * (boughs[1] - boughs[0])), [range(r, 0.55, 1.0) - 0.45 * low * Math.min(1, (boughs[1] - boughs[0]) * 2), range(r, 0.02, 0.3)], 1);
  }
  { const [cx, cz] = centre(top); limb([cx, top - 0.2, cz], r() * 6.28, height - top + 0.4, girth * 0.36, [1.45, 1.0], 0); }
  for (let s = 0, tries = 0; s < strands && tries < strands * 6; tries++) {
    const at = holds[Math.floor(r() * holds.length)];
    if (!at || !open(at[0], at[1] - 1.5, at[2], "strand")) continue;
    const long = range(r, 1.0, Math.min(4.2, at[1] * 0.42)), tone = range(r, 0.75, 1.1), turn = r() * 6.28;
    for (const quarter of [0, 1.5708]) leafBlade(leaves, { at: [at[0], at[1] - 0.05, at[2]], turn: turn + quarter, pitch: [-1.5, -1.6], length: long, width: range(r, 0.3, 0.44), tile: tiles.vine, cup: 0, segments: 4, columns: 1, tint: [tone, tone, tone * 0.9], bend: [0.05, 1] });
    s++;
  }
  const limbWood = woodGeometry(wood).toNonIndexed(), trunk = mergeGeometries([trunkWood, limbWood]);
  trunkWood.dispose(); limbWood.dispose();
  return { trunk, crown: foliageGeometry(leaves), holds, fins: finAt.map((f) => ({ a: f.a, far: f.far })), centre, top };
}

/** Fibrous tree fern trunk topped with a crown of arching fronds (including drooping dead lower fronds). */
export function treeFernShape({ tiles, seed = 1, height = 2.6, girth = 0.13, fronds = 13, length = 2.0 }: TreeFernOptions): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const r = rng(seed * 263 + 17), N = makeNoise(seed + 90), wood = emptyWood(), leaves = emptyFoliage();
  const lean: [number, number] = [range(r, -0.12, 0.12), range(r, -0.12, 0.12)];
  const path: [number, number, number][] = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [lean[0] * height * t * t, -0.3 + (height + 0.3) * t, lean[1] * height * t * t]; });
  sweepWood(wood, { path, radius: (t) => girth * (1.25 - 0.35 * t + 0.5 * Math.exp(-t * 9)), sides: 9, rough: (t, a) => 0.16 * N.fbm(a * 2.2, t * 14, 2) });
  const top = path[6] as [number, number, number], spin = r() * 6.28;
  for (let i = 0; i < fronds; i++) {
    const t = i / (fronds - 1), dead = t > 0.86 && r() < 0.8, long = length * range(r, 0.75, 1.1) * (dead ? 0.75 : 1), from = dead ? range(r, -0.5, -0.1) : 1.25 - 1.0 * t + range(r, -0.1, 0.1);
    const k = range(r, 0.78, 1.1);
    leafBlade(leaves, {
      at: [top[0], top[1] - 0.04, top[2]], turn: spin + i * 2.39996, pitch: [from, dead ? -1.4 : from - range(r, 0.9, 1.5)], roll: range(r, -0.15, 0.15), length: long, width: long * range(r, 0.36, 0.44), tile: tiles.frond,
      cup: 0.07, segments: 6, columns: 2, tint: dead ? [0.62 * k, 0.4 * k, 0.16 * k] : [k, k, k * 0.92], bend: [0, 1], ease: 1.3,
    });
  }
  return { trunk: woodGeometry(wood), crown: foliageGeometry(leaves) };
}

/** Understorey sapling with forked upper limbs, each carrying a wheel of palmate umbrella leaves. */
export function umbrellaTreeShape({ tiles, seed = 1, height = 6, girth = 0.1, forks = 3, leaves = 8, size = [0.9, 1.3], open = () => 1 }: UmbrellaTreeOptions): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; forks: [number, number, number][] } {
  const r = rng(seed * 211 + 5), N = makeNoise(seed + 33), wood = emptyWood(), out = emptyFoliage();
  const lean: [number, number] = [range(r, -0.1, 0.1), range(r, -0.1, 0.1)], stem = height * 0.72;
  const path: [number, number, number][] = Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [lean[0] * stem * t * t + 0.06 * Math.sin(t * 5 + seed), -0.3 + (stem + 0.3) * t, lean[1] * stem * t * t + 0.06 * Math.cos(t * 4 + seed)]; });
  sweepWood(wood, { path, radius: (t) => girth * (1.3 - 0.55 * t + 0.6 * Math.exp(-t * 12)), sides: 8, rough: (t, a) => 0.07 * N.fbm(a * 2, t * 20, 2) });
  const spin = r() * 6.28, crownAt: [number, number, number][] = [];
  for (let f = 0; f < forks; f++) {
    const limb = arc(path[7] as Vec3, { turn: spin + (f / forks) * 6.2832 + range(r, -0.3, 0.3), pitch: [range(r, 0.9, 1.3), range(r, 0.5, 0.9)], length: (height - stem) * range(r, 0.8, 1.25), steps: 4 });
    sweepWood(wood, { path: limb, radius: [girth * 0.6, girth * 0.3], sides: 6 });
    crownAt.push(limb[4] as [number, number, number]);
  }
  for (const at of crownAt) {
    const n = Math.round(leaves * range(r, 0.8, 1.2)), turn0 = r() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = i / n, turn = turn0 + i * 2.39996, long = range(r, size[0], size[1]) * (0.75 + 0.25 * t), up = 1.0 - 1.1 * t + range(r, -0.1, 0.1);
      const stalk = arc(at, { turn, pitch: [up, up - 0.35], length: long * range(r, 0.55, 0.8), steps: 3 }), k = range(r, 0.72, 1.1);
      const tip = stalk[3] as [number, number, number];
      if (!open(tip[0], tip[1], tip[2])) continue;
      sweep(out, { path: stalk, radius: [0.022, 0.012], sides: 4, tile: tiles.plain, tint: [0.1 * k, 0.15 * k, 0.05 * k], bend: [0.1, 0.4], closed: false });
      const tilt = up - 0.75 + range(r, -0.15, 0.15);
      leafBlade(out, { at: tip, turn, pitch: [tilt, tilt - range(r, 0.2, 0.5)], roll: range(r, -0.25, 0.25), length: long, width: long, back: long * 0.4, tile: tiles.umbrella, cup: -0.07, segments: 3, columns: 2, tint: [k, k, k * 0.9], bend: [0.4, 1] });
    }
  }
  return { trunk: woodGeometry(wood), crown: foliageGeometry(out), forks: crownAt };
}

/** Woody liana rope hanging between `from` and `to`, returning its geometry, path, and `at(t)` sampler. */
export function lianaShape({ from, to, sag = 1.5, girth = 0.05, seed = 1, sides = 6, steps = 16 }: LianaOptions): { wood: THREE.BufferGeometry; path: [number, number, number][]; at: (t: number) => [number, number, number] } {
  const r = rng(seed * 173 + 7), N = makeNoise(seed + 55), wood = emptyWood(), swing: [number, number] = [range(r, -0.35, 0.35), range(r, -0.35, 0.35)];
  const path = hang(from, to, { sag, steps, sway: swing }).map(([x, y, z], i): [number, number, number] => { const w = Math.sin((i / steps) * Math.PI) * 0.16; return [x + w * Math.sin(i * 0.62 + seed), y + w * 0.6 * Math.sin(i * 0.81 + seed * 2), z + w * Math.cos(i * 0.53 + seed)]; });
  sweepWood(wood, { path, radius: () => girth, sides, rough: (t, a) => 0.25 * N.fbm(a * 1.3 + t * 30, seed, 2), closed: false });
  const _a = new THREE.Vector3();
  return {
    wood: woodGeometry(wood), path,
    at(t: number): [number, number, number] {
      const f = Math.min(0.9999, Math.max(0, t)) * steps, i = Math.floor(f), u = f - i;
      const p0 = path[i] as [number, number, number], p1 = path[i + 1] as [number, number, number];
      return _a.set(p0[0], p0[1], p0[2]).lerp(new THREE.Vector3(p1[0], p1[1], p1[2]), u).toArray() as [number, number, number];
    },
  };
}

/** Tapered surface root swept along `path`, ready for `paintGeometry`. */
export function rootShape({ path, girth = [0.16, 0.03], seed = 1, sides = 7 }: RootOptions): THREE.BufferGeometry {
  const N = makeNoise(seed + 21), wood = emptyWood();
  sweepWood(wood, { path, radius: (t) => girth[0] + (girth[1] - girth[0]) * Math.pow(t, 0.8), sides, rough: (t, a) => 0.14 * N.fbm(a * 1.6 + t * 12, seed * 0.7, 2) });
  return woodGeometry(wood);
}
