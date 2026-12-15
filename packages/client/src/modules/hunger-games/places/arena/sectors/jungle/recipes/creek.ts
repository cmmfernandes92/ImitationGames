import { clamp01, lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { FramePointRef, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { JungleCreekData, JungleLie } from "./land-types.ts";

/**
 * Creek spline sampling, cascades, width/depth profiles, and spatial lookup grid.
 */

type Noise = ReturnType<typeof makeNoise>;

/** Built creek geometry data together with nearest-station queries. */
export interface JungleCreekBuilt {
  readonly creek: JungleCreekData;
  creekAt(x: number, z: number): { d: number; i: number };
  dry(x: number, z: number, gap?: number): boolean;
  resetCache(): void;
}

function course(points: readonly (readonly [number, number])[], step: number): { points: [number, number][]; length: number; stride: number } {
  const dense: [number, number][] = [];
  const P = (i: number): readonly [number, number] => points[Math.min(points.length - 1, Math.max(0, i))] as readonly [number, number];
  for (let i = 0; i < points.length - 1; i++) {
    const a = P(i - 1);
    const b = P(i);
    const c = P(i + 1);
    const d = P(i + 2);
    for (let s = 0; s < 24; s++) {
      const t = s / 24;
      const t2 = t * t;
      const t3 = t2 * t;
      dense.push([
        0.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3),
        0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3),
      ]);
    }
  }
  const lastPt = points[points.length - 1] as readonly [number, number];
  dense.push([lastPt[0], lastPt[1]]);
  let length = 0;
  const run = [0];
  for (let i = 1; i < dense.length; i++) {
    const cur = dense[i] as [number, number];
    const prev = dense[i - 1] as [number, number];
    length += Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    run.push(length);
  }
  const count = Math.ceil(length / step);
  const out: [number, number][] = [];
  for (let k = 0, i = 1; k <= count; k++) {
    const at = (k / count) * length;
    while (i < dense.length - 1 && (run[i] as number) < at) i++;
    const t = (at - (run[i - 1] as number)) / Math.max(1e-9, (run[i] as number) - (run[i - 1] as number));
    const p0 = dense[i - 1] as [number, number];
    const p1 = dense[i] as [number, number];
    out.push([lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t)]);
  }
  return { points: out, length, stride: length / count };
}

/** Builds the sampled jungle creek centreline, profiles, and spatial lookup grid. */
export function buildJungleCreek(frame: SectorFrame, K: JungleLie["creek"], N: Noise): JungleCreekBuilt {
  const { point } = frame;
  const knotsAt: [number, number][] = K.path.map(([at], j) => {
    const [x, z] = point(at);
    const last = j >= K.path.length - 2;
    const a = N.noise(j * 3.7 + 1.3, 9.1) * 6.28;
    return last || j === 0 ? [x, z] : [x + Math.cos(a) * K.nudge, z + Math.sin(a) * K.nudge];
  });
  const made = course(knotsAt, 0.08);
  const COUNT = made.points.length - 1;
  const stride = made.stride;
  const cx = Float32Array.from(made.points, (p) => p[0]);
  const cz = Float32Array.from(made.points, (p) => p[1]);
  const knots = knotsAt.map(([x, z]) => {
    let at = 0;
    let least = Infinity;
    for (let i = 0; i <= COUNT; i++) {
      const d = ((cx[i] as number) - x) ** 2 + ((cz[i] as number) - z) ** 2;
      if (d < least) {
        least = d;
        at = i;
      }
    }
    return at;
  });
  const floor = new Float32Array(COUNT + 1);
  for (let j = 0; j < knots.length - 1; j++) {
    const k0 = knots[j] as number;
    const k1 = knots[j + 1] as number;
    const h0 = (K.path[j] as readonly [FramePointRef, number])[1];
    const h1 = (K.path[j + 1] as readonly [FramePointRef, number])[1];
    for (let i = k0; i <= k1; i++) floor[i] = lerp(h0, h1, (i - k0) / Math.max(1, k1 - k0));
  }
  const falls: number[] = [];
  const drops: number[] = [];
  for (let j = 0; j < knots.length - 2; j++) {
    const h0 = (K.path[j] as readonly [FramePointRef, number])[1];
    const h1 = (K.path[j + 1] as readonly [FramePointRef, number])[1];
    if (h0 - h1 > 0.05) {
      falls.push(Math.round(lerp(knots[j] as number, knots[j + 1] as number, 0.55)));
      drops.push(h0 - h1);
    }
  }
  const ends = [...falls, COUNT];
  const levels = ends.map((e) => (floor[e] as number) - K.cut);
  const poolAt = COUNT - Math.round(K.pool / stride);
  const springTo = Math.round((K.spring * 1.6) / stride);
  const surf = new Float32Array(COUNT + 1);
  const wide = new Float32Array(COUNT + 1);
  const speed = new Float32Array(COUNT + 1).fill(0.3);
  const froth = new Float32Array(COUNT + 1);
  const deep = new Float32Array(COUNT + 1);
  const LIP = Math.max(2, Math.round(0.16 / stride));
  for (let i = 0, j = 0; i <= COUNT; i++) {
    while (i > (ends[j] as number)) j++;
    const from = j ? (ends[j - 1] as number) : 0;
    const u = (i - from) / Math.max(1, (ends[j] as number) - from);
    surf[i] = levels[j] as number;
    const stream = i > poolAt ? 0 : K.width * (0.72 + 0.6 * Math.sin(Math.PI * u)) * (0.85 + (0.35 * i) / COUNT) * (1 + 0.22 * N.fbm(i * 0.05, 3.3, 2));
    const pool = 2 * Math.sqrt(Math.max(0, K.pool ** 2 - ((i - poolAt) * stride) ** 2)) * (1 + 0.16 * N.fbm(i * 0.09, 7.7, 2));
    const spring = i < springTo ? 2 * K.spring * Math.sqrt(Math.max(0, 1 - ((i * stride - K.spring * 0.7) / (K.spring * 0.95)) ** 2)) : 0;
    wide[i] = Math.max(stream * smooth(-1, 5, i), pool, spring);
    const inPool = smooth(K.pool * 1.15, K.pool * 0.3, Math.abs(i - poolAt) * stride);
    deep[i] = lerp(K.deep[0], K.deep[1], inPool);
    if (inPool > 0.2) speed[i] = 0.05;
  }
  falls.forEach((f, j) => {
    const white = clamp01(0.45 + (drops[j] as number) * 2.2);
    for (let i = Math.max(0, f - LIP); i <= Math.min(COUNT, f + LIP * 8); i++) {
      if (i <= f + LIP) {
        surf[i] = lerp(levels[j] as number, levels[j + 1] as number, smooth(f - LIP, f + LIP, i));
        speed[i] = 1.3;
      }
      froth[i] = Math.max(
        froth[i] as number,
        white * (i <= f + LIP ? Math.exp(-(((i - f) / (LIP * 0.7)) ** 2)) : 0.55 * Math.exp(-((i - f - LIP) * stride) / 0.13)),
      );
    }
  });

  const CELL = 1;
  const reach = K.dell[1] + 0.7;
  const grid = new Map<number, number[]>();
  const cell = (i: number, j: number): number => i * 100003 + j;
  const cellOf = (x: number, z: number): number => cell(Math.floor(x / CELL), Math.floor(z / CELL));
  for (let i = 0; i <= COUNT; i++) {
    const k = cellOf(cx[i] as number, cz[i] as number);
    let list = grid.get(k);
    if (!list) {
      list = [];
      grid.set(k, list);
    }
    list.push(i);
  }
  const span = Math.ceil(reach / CELL);
  const near = { d: Infinity, i: 0 };
  let lastX = NaN;
  let lastZ = NaN;
  const creekAt = (x: number, z: number): { d: number; i: number } => {
    if (x === lastX && z === lastZ) return near;
    lastX = x;
    lastZ = z;
    let best = Infinity;
    let at = 0;
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let a = -span; a <= span; a++) {
      for (let b = -span; b <= span; b++) {
        const list = grid.get(cell(gx + a, gz + b));
        if (!list) continue;
        for (const i of list) {
          const dx = x - (cx[i] as number);
          const dz = z - (cz[i] as number);
          const d = dx * dx + dz * dz;
          if (d < best) {
            best = d;
            at = i;
          }
        }
      }
    }
    near.d = best < reach * reach ? Math.sqrt(best) : Infinity;
    near.i = at;
    return near;
  };
  const dry = (x: number, z: number, gap = 0.25): boolean => {
    const b = creekAt(x, z);
    return b.d > (wide[b.i] as number) / 2 + gap;
  };
  const springIdx = Math.round((K.spring * 0.7) / stride);

  return {
    creek: {
      count: COUNT,
      stride,
      x: cx,
      z: cz,
      floor,
      surf,
      wide,
      speed,
      froth,
      deep,
      falls,
      drops,
      lip: LIP,
      pool: { x: cx[poolAt] as number, z: cz[poolAt] as number, radius: K.pool, level: surf[poolAt] as number },
      spring: { x: cx[springIdx] as number, z: cz[springIdx] as number, level: surf[0] as number },
    },
    creekAt,
    dry,
    resetCache() {
      lastX = NaN;
    },
  };
}
