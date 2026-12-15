import * as THREE from "three";
import { makeNoise } from "../../land/recipes/noise.ts";
import { range, rng, type Random } from "../../rng.ts";
import type { RgbTuple, TileRect, Vec3 } from "./foliage.ts";
import type { MasonryBlock, Point3 } from "./masonry.ts";

/** Ivy and creeper card geometry builders climbing masonry blocks or trailing along the ground. */

/** Options for `ivyOn`. Lengths in metres. */
export interface IvyOnOptions {
  /** Root position `[x, z]`, metres. */
  readonly at: readonly [number, number];
  /** Horizontal spread radius along masonry, metres. */
  readonly reach?: number;
  /** Vertical climb height above root ground, metres. */
  readonly climb?: number;
  readonly ground?: (x: number, z: number) => number;
  readonly tiles: readonly TileRect[];
  readonly tint?: (r: Random) => RgbTuple;
  /** Cards per square metre of masonry face. */
  readonly density?: number;
  /** Card size range `[min, max]`, metres. */
  readonly size?: readonly [number, number];
  readonly allow?: (x: number, y: number, z: number, radius: number) => boolean;
  readonly seed?: number;
}

/** Options for `ivyAlong`. Lengths in metres. */
export interface IvyAlongOptions {
  readonly path: readonly Vec3[];
  /** Half-width of leaf scatter either side of path, metres. */
  readonly width?: number;
  readonly tiles: readonly TileRect[];
  readonly tint?: (r: Random) => RgbTuple;
  /** Spacing between cards along the path, metres. */
  readonly every?: number;
  readonly size?: readonly [number, number];
  readonly allow?: (x: number, y: number, z: number, radius: number) => boolean;
  readonly seed?: number;
}

const SIDES: readonly (readonly [number, number, number, number])[] = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const TOP: readonly [number, number, number, number] = [4, 5, 6, 7];

interface CardBuffers {
  readonly position: number[];
  readonly normal: number[];
  readonly uv: number[];
  readonly color: number[];
  readonly bend: number[];
  readonly index: number[];
}

const emptyCards = (): CardBuffers => ({ position: [], normal: [], uv: [], color: [], bend: [], index: [] });

function card(out: CardBuffers, c: Vec3, n: Vec3, up: Vec3, size: number, tile: TileRect, tint: RgbTuple, bend: number): void {
  let rx = up[1] * n[2] - up[2] * n[1], ry = up[2] * n[0] - up[0] * n[2], rz = up[0] * n[1] - up[1] * n[0];
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  const ux = n[1] * rz - n[2] * ry, uy = n[2] * rx - n[0] * rz, uz = n[0] * ry - n[1] * rx, h = size / 2, base = out.position.length / 3;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    out.position.push(c[0] + (rx * a + ux * b) * h, c[1] + (ry * a + uy * b) * h, c[2] + (rz * a + uz * b) * h);
    out.normal.push(n[0], n[1], n[2]);
    out.uv.push(a < 0 ? tile[0] : tile[2], b < 0 ? tile[1] : tile[3]);
    out.color.push(tint[0], tint[1], tint[2]);
    out.bend.push(b < 0 ? bend : bend * 0.3);
  }
  out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function cardsGeometry(out: CardBuffers): THREE.BufferGeometry | null {
  if (!out.index.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(out.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(out.color, 3));
  g.setAttribute("aBend", new THREE.Float32BufferAttribute(out.bend, 1));
  g.setIndex(out.index);
  return g;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
}

/** Places ivy cards over the exposed faces of masonry `blocks` near `at`; returns `null` if nothing is in reach. */
export function ivyOn(blocks: readonly MasonryBlock[], { at, reach = 2, climb = 3, ground = () => 0, tiles, tint = () => [0.12, 0.22, 0.05], density = 13, size = [0.3, 0.5], allow = () => true, seed = 1 }: IvyOnOptions): THREE.BufferGeometry | null {
  const r = rng(seed * 4099 + 13), N = makeNoise(seed + 501), out = emptyCards(), foot = ground(at[0], at[1]);
  for (const B of blocks) {
    const P = B.p, cx = (P[0][0] + P[6][0]) / 2, cz = (P[0][2] + P[6][2]) / 2;
    if (Math.hypot(cx - at[0], cz - at[1]) > reach * 1.5 + 1.2 || P[0][1] - foot > climb * 1.4) continue;
    const quads = B.loose ? [...SIDES, TOP] : SIDES;
    for (const q of quads) {
      const a = P[q[0]] as Point3, b = P[q[1]] as Point3, c = P[q[2]] as Point3, d = P[q[3]] as Point3;
      let nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
      let ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
      let nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      const twice = Math.hypot(nx, ny, nz);
      if (twice < 0.02) continue;
      nx /= twice; ny /= twice; nz /= twice;
      const mx = (a[0] + c[0]) / 2, my = (a[1] + c[1]) / 2, mz = (a[2] + c[2]) / 2;
      if (nx * (mx - cx) + nz * (mz - cz) + ny * (my - (P[0][1] + P[6][1]) / 2) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      if (q !== TOP && B.face && B.kind !== "fallen" && !B.round && Math.abs(nx * B.face[0] + nz * B.face[1]) < 0.7) continue;
      const far = Math.hypot(mx - at[0], mz - at[1]), high = my - foot, patch = N.fbm(mx * 0.9 + my * 0.7, mz * 0.9 - my * 0.5, 2);
      const grown = (1 - smoothstep(reach * 0.55, reach * (1 + 0.35 * patch), far)) * (1 - smoothstep(climb * 0.6, climb * (1 + 0.3 * patch), high)) * Math.min(1, 0.75 + 0.9 * patch + (q === TOP ? 0.3 : 0));
      if (grown <= 0.02) continue;
      const many = twice * density * grown, count = Math.floor(many) + (r() < many % 1 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const u = r(), v = r(), off = range(r, 0.025, 0.1), big = range(r, size[0], size[1]);
        const p0 = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + c[0] * u) * v;
        const p1 = (a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + c[1] * u) * v;
        const p2 = (a[2] * (1 - u) + b[2] * u) * (1 - v) + (d[2] * (1 - u) + c[2] * u) * v;
        const at3: Vec3 = [p0 + nx * off, p1 + ny * off, p2 + nz * off];
        if (!allow(at3[0], at3[1], at3[2], big * 0.6)) continue;
        const lx = nx + range(r, -0.45, 0.45), ly = ny + range(r, -0.3, 0.45), lz = nz + range(r, -0.45, 0.45), ll = Math.hypot(lx, ly, lz);
        const up: Vec3 = q === TOP ? [range(r, -1, 1), 0.2, range(r, -1, 1)] : [range(r, -0.5, 0.5), 1, range(r, -0.5, 0.5)];
        card(out, at3, [lx / ll, ly / ll, lz / ll], up, big, tiles[Math.floor(r() * tiles.length)] as TileRect, tint(r), 0.5);
      }
    }
  }
  return cardsGeometry(out);
}

/** Places trailing creeper cards along a ground `path`; returns `null` if no cards are placed. */
export function ivyAlong({ path, width = 0.3, tiles, tint = () => [0.12, 0.22, 0.05], every = 0.16, size = [0.24, 0.4], allow = () => true, seed = 1 }: IvyAlongOptions): THREE.BufferGeometry | null {
  const r = rng(seed * 2221 + 7), out = emptyCards();
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i] as Vec3, b = path[i + 1] as Vec3, len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(len / every));
    const dx = (b[0] - a[0]) / len, dz = (b[2] - a[2]) / len;
    for (let k = 0; k < n; k++) {
      const t = (k + r()) / n, side = range(r, -1, 1) * width, big = range(r, size[0], size[1]);
      const c: Vec3 = [a[0] + (b[0] - a[0]) * t - dz * side, a[1] + (b[1] - a[1]) * t + range(r, 0.02, 0.06), a[2] + (b[2] - a[2]) * t + dx * side];
      if (!allow(c[0], c[1], c[2], big * 0.6)) continue;
      const lx = range(r, -0.3, 0.3), ly = 1, lz = range(r, -0.3, 0.3), ll = Math.hypot(lx, ly, lz);
      card(out, c, [lx / ll, ly / ll, lz / ll], [dx + range(r, -0.6, 0.6), 0, dz + range(r, -0.6, 0.6)], big, tiles[Math.floor(r() * tiles.length)] as TileRect, tint(r), 0.15);
    }
  }
  return cardsGeometry(out);
}
