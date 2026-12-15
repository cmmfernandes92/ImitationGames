import * as THREE from "three";
import { lerp } from "../../land/recipes/noise.ts";
import { range, rng, type Random } from "../../rng.ts";
import { boxBlock, type BlockCorners, type MasonryBlock, type Point3 } from "./masonry-geometry.ts";

/** Secondary masonry structures: pillars, stair flights, tumbled blocks, flagstones, and shared course-run splitting. */

/** Options for `pillarBlocks`. Lengths in metres. */
export interface PillarOptions {
  readonly side?: number;
  readonly height?: number;
  readonly plinth?: number;
  readonly course?: readonly [number, number];
  readonly seed?: number;
  readonly wear?: number;
  readonly lean?: number;
  readonly cell?: number;
  readonly broken?: number;
}

/** Options for `flightBlocks`. Lengths in metres. */
export interface FlightOptions {
  readonly width?: number;
  readonly tread?: number;
  readonly riser?: number;
  readonly steps?: number;
  readonly seed?: number;
  readonly wear?: number;
  readonly gone?: number;
  readonly long?: readonly [number, number];
  readonly cell?: number;
  readonly under?: number;
}

/** Options for `tumbledBlock`. Lengths in metres, angles in radians. */
export interface TumbledOptions {
  readonly at?: readonly [number, number, number];
  readonly size?: readonly [number, number, number];
  readonly seed?: number;
  readonly sink?: number;
  readonly wear?: number;
  readonly cell?: number;
  readonly tilt?: number;
}

/** Options for `flagBlocks`. Lengths in metres, angles in radians. */
export interface FlagOptions {
  readonly at?: readonly [number, number];
  readonly turn?: number;
  readonly length?: number;
  readonly width?: number;
  readonly row?: readonly [number, number];
  readonly long?: readonly [number, number];
  readonly height?: (x: number, z: number) => number;
  readonly keep?: (x: number, z: number) => number;
  readonly level?: (x: number, z: number) => boolean;
  readonly thick?: number;
  readonly proud?: number;
  readonly seed?: number;
  readonly wear?: number;
  readonly step?: number;
  readonly askew?: number;
  readonly gap?: readonly [number, number];
  readonly sunk?: number;
  readonly tilt?: number;
  readonly split?: number;
}

/** Splits `[from, to]` into random block spans for one masonry course, absorbing short end stubs. */
export function courseRuns(r: Random, from: number, to: number, long: readonly [number, number], start = r()): [number, number][] {
  const runs: [number, number][] = [];
  let s = from - start * long[1] * 0.8;
  while (s < to - 1e-6) {
    let len = range(r, long[0], long[1]);
    if (to - (s + len) < long[0] * 0.45) len = to - s;
    const a = Math.max(from, s), b = Math.min(to, s + len);
    if (b - a > 0.14) runs.push([a, b]);
    s += len;
  }
  return runs;
}

/** Square stone pillar, one block per course, with a broken top block. */
export function pillarBlocks({ side = 0.8, height = 2, plinth = 0.3, course = [0.5, 0.8], seed = 1, wear = 0.04, lean = 0, cell = 0.36, broken = 0.6 }: PillarOptions = {}): MasonryBlock[] {
  const r = rng(seed * 3571 + 3), blocks: MasonryBlock[] = [], half = side / 2;
  let y = -0.25;
  if (plinth) { blocks.push(boxBlock({ s: [-half - 0.08, half + 0.08], y: [y, plinth], t: [-half - 0.08, half + 0.08], wear: wear * 1.5, tone: range(r, -1, 1), cell })); y = plinth; }
  const turnAt = r() * 6.28;
  while (y < height - 0.12) {
    const h = Math.min(range(r, course[0], course[1]), height - y), last = y + h >= height - 0.12, y1 = last ? height : y + h;
    const dx = range(r, -0.015, 0.015) + lean * (y / Math.max(height, 1)) * Math.cos(turnAt), dz = range(r, -0.015, 0.015) + lean * (y / Math.max(height, 1)) * Math.sin(turnAt), w = half * range(r, 0.97, 1.02);
    const sort = r(), b = boxBlock({ s: [dx - w, dx + w], y: [y, y1 - 0.008], t: [dz - w, dz + w], wear: wear * (last ? 2 : sort < 0.2 ? range(r, 1.8, 2.6) : range(r, 0.8, 1.4)), spall: sort > 0.85 ? range(r, 0.03, 0.06) : 0, tone: range(r, -1, 1), cell, loose: last });
    if (last && broken) {
      for (let c = 4; c < 8; c++) (b.p[c] as Point3)[1] -= r() * broken * Math.min(h, 0.7);
      const turn = range(r, -0.14, 0.14), c = Math.cos(turn), sn = Math.sin(turn), ox = range(r, -0.05, 0.05), oz = range(r, -0.05, 0.05);
      for (const p of b.p) { const x = p[0] - dx, z = p[2] - dz; p[0] = dx + x * c - z * sn + ox; p[2] = dz + x * sn + z * c + oz; }
    }
    blocks.push(b);
    y = y1;
  }
  return blocks;
}

/** Flight of stone steps climbing toward `+t`, `s` across, with worn nosings. */
export function flightBlocks({ width = 3, tread = 0.4, riser = 0.18, steps = 5, seed = 1, wear = 0.03, gone = 0.08, long = [0.8, 1.5], cell = 0.5, under = 0.22 }: FlightOptions = {}): MasonryBlock[] {
  const r = rng(seed * 2909 + 7), blocks: MasonryBlock[] = [];
  for (let k = 1; k <= steps; k++) {
    for (const [a, b] of courseRuns(r, -width / 2, width / 2, long)) {
      if (r() < gone) continue;
      const sunk = range(r, -0.012, 0.012), b0 = boxBlock({ s: [a + 0.008, b - 0.008], y: [(k - 1) * riser - under, k * riser + sunk], t: [(k - 1) * tread - 0.01, k * tread + 0.07], wear: wear * range(r, 0.8, 1.3), tone: range(r, -1, 1), kind: "step", cell });
      const worn = wear * range(r, 1.5, 3.2) * (1 - 0.5 * Math.min(1, Math.abs((a + b) / width)));
      b0.chips = [null, null, null, null, worn, worn, null, null];
      b0.p[4][1] -= r() * 0.02; b0.p[5][1] -= r() * 0.02;
      blocks.push(b0);
    }
  }
  return blocks;
}

/** Fallen stone block settled into the ground at `at`. */
export function tumbledBlock({ at = [0, 0, 0], size = [0.9, 0.45, 0.6], seed = 1, sink = 0.3, wear = 0.05, cell = 0.4, tilt = 0.45 }: TumbledOptions = {}): MasonryBlock {
  const r = rng(seed * 6133 + 11), [w, h, d] = size;
  const b = boxBlock({ s: [-w / 2, w / 2], y: [-h / 2, h / 2], t: [-d / 2, d / 2], wear: wear * range(r, 0.9, 1.8), tone: range(r, -1, 1), kind: "fallen", loose: true, cell, whole: true });
  const e = new THREE.Euler((Math.floor(r() * 4) * Math.PI) / 2 + range(r, -tilt, tilt), r() * 6.28, (Math.floor(r() * 2) * Math.PI) / 2 + range(r, -tilt, tilt), "YXZ");
  const m = new THREE.Matrix4().makeRotationFromEuler(e), v = new THREE.Vector3();
  let low = Infinity, high = -Infinity;
  for (const p of b.p) { v.set(p[0], p[1], p[2]).applyMatrix4(m); p[0] = v.x; p[1] = v.y; p[2] = v.z; low = Math.min(low, v.y); high = Math.max(high, v.y); }
  const lift = -low - (high - low) * sink * range(r, 0.6, 1.2);
  for (const p of b.p) { p[0] += at[0]; p[1] += at[1] + lift; p[2] += at[2]; }
  b.reach = Math.hypot(w, d) / 2;
  return b;
}

/** Weathered flagstone paving in world coordinates, conforming to `height(x, z)` with gaps, tilt, and cracked flags. */
export function flagBlocks({
  at = [0, 0], turn = 0, length = 4, width = 3, row = [0.45, 0.85], long = [0.5, 1.2], height = () => 0,
  keep = () => 1, level = () => false, thick = 0.07, proud = 0.03, seed = 1, wear = 0.03, step = 0.07,
  askew = 0.045, gap = [0.015, 0.055], sunk = 0.35, tilt = 0.028, split = 0.22,
}: FlagOptions = {}): MasonryBlock[] {
  const r = rng(seed * 1877 + 23), blocks: MasonryBlock[] = [], c = Math.cos(turn), sn = Math.sin(turn);
  const world = (s: number, t: number): [number, number] => [at[0] + s * c - t * sn, at[1] + s * sn + t * c];
  type Quad2 = readonly [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
  const flag = (quad: Quad2): void => {
    const corners = quad.map(([s, t]) => world(s, t)) as [[number, number], [number, number], [number, number], [number, number]];
    const mx = (corners[0][0] + corners[2][0]) / 2, mz = (corners[0][1] + corners[2][1]) / 2;
    const ys = corners.map(([x, z]) => height(x, z)), low = Math.min(...ys), high = Math.max(...ys);
    if (high - low > step) return;
    const flat = level(mx, mz), lift = flat ? proud * range(r, 0.5, 1) : Math.max(0.003, proud * range(r, 0.3, 1.3) - (r() < sunk ? range(r, 0.006, 0.02) : 0));
    const tx = flat ? 0 : range(r, -tilt, tilt), tz = flat ? 0 : range(r, -tilt, tilt);
    const bot = corners.map(([x, z], i): Point3 => [x, (ys[i] as number) - thick, z]);
    const top = corners.map(([x, z], i): Point3 => [x, (ys[i] as number) + lift + (x - mx) * tx + (z - mz) * tz + range(r, -0.004, 0.004), z]);
    blocks.push({
      p: [...bot, ...top] as BlockCorners,
      wear: wear * range(r, 0.8, 1.8), tone: range(r, -1, 1), kind: "flag", cell: 0.7, at: [mx, mz], loose: r() < 0.5,
    });
  };
  for (let t = 0; t < length - 0.2;) {
    const d = Math.min(range(r, row[0], row[1]), length - t);
    for (const [a, b] of courseRuns(r, -width / 2, width / 2, long)) {
      const [mx, mz] = world((a + b) / 2, t + d / 2);
      if (r() > keep(mx, mz)) continue;
      const j = (): number => range(r, -askew, askew), g = (): number => range(r, gap[0], gap[1]) / 2;
      const q: Quad2 = [[a + g() + j(), t + g() + j()], [b - g() + j(), t + g() + j()], [b - g() + j(), t + d - g() + j()], [a + g() + j(), t + d - g() + j()]];
      if (b - a > 0.65 && r() < split) {
        const m = lerp(a, b, range(r, 0.35, 0.65)), lean = range(r, -0.1, 0.1), crack = range(r, 0.012, 0.03);
        flag([q[0], [m - crack + lean, q[1][1]], [m - crack - lean, q[2][1]], q[3]]);
        flag([[m + crack + lean, q[0][1]], q[1], q[2], [m + crack - lean, q[3][1]]]);
      } else flag(q);
    }
    t += d;
  }
  return blocks;
}
