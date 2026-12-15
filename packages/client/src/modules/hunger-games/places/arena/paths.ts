/**
 * Ground-plane paths bent round circular obstacles and sampled at an even pace. Points are `[x, z]` in metres.
 */

/** A 2D point `[x, z]` in the ground plane, metres. */
export type GroundPoint = readonly [number, number];

/** A circular obstacle on the ground: centre `[x, z]` and radius `r`, metres. */
export interface GroundObstacle {
  readonly at: GroundPoint;
  readonly r: number;
}

/** Options controlling obstacle clearance and tie-breaking side for `route`. */
export interface RouteOptions {
  /** Extra clearance added outside each obstacle's radius, metres (default 0.35). */
  readonly margin?: number;
  /** Tie-breaking side (`1` or `-1`) when a leg runs straight through an obstacle's centre. */
  readonly side?: 1 | -1;
  /** Maximum recursive split depth (default 4). */
  readonly depth?: number;
}

/** A smooth arc-length-parameterised path through a sequence of ground corners. */
export interface Way {
  /** Total path length, metres. */
  readonly length: number;
  /** Ground position `[x, z]` at normalised distance `k` in `[0, 1]`. */
  at(k: number): [number, number];
  /** Unit ground tangent `[dx, dz]` at normalised distance `k` in `[0, 1]`. */
  ahead(k: number): [number, number];
}

const sub = (a: GroundPoint, b: GroundPoint): [number, number] => [a[0] - b[0], a[1] - b[1]];
const len = (a: GroundPoint): number => Math.hypot(a[0], a[1]);

/** The point of segment a–b nearest to p, and how far along it lies (0–1). */
function nearest(a: GroundPoint, b: GroundPoint, p: GroundPoint): { readonly t: number; readonly at: [number, number] } {
  const d = sub(b, a);
  const l2 = d[0] * d[0] + d[1] * d[1];
  const t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
  return { t, at: [a[0] + d[0] * t, a[1] + d[1] * t] };
}

/** Returns ground corners from `from` to `to` (inclusive), bent round circular `obstacles`. */
export function route(
  from: GroundPoint,
  to: GroundPoint,
  obstacles: readonly GroundObstacle[] = [],
  { margin = 0.35, side = 1, depth = 4 }: RouteOptions = {},
): GroundPoint[] {
  function leg(a: GroundPoint, b: GroundPoint, left: number): GroundPoint[] {
    if (!left) return [];
    let worst: { readonly o: GroundObstacle; readonly n: { readonly t: number; readonly at: [number, number] }; readonly gap: number } | null = null;
    for (const o of obstacles) {
      const n = nearest(a, b, o.at);
      const gap = len(sub(n.at, o.at)) - (o.r + margin);
      // An end that already stands inside a disc (a tribute beside a pod) is not that disc's to move.
      if (gap < -1e-6 && n.t > 0.02 && n.t < 0.98 && (!worst || gap < worst.gap)) worst = { o, n, gap };
    }
    if (!worst) return [];
    const { o, n } = worst;
    let out = sub(n.at, o.at);
    let l = len(out);
    if (l < 1e-4) {
      const d = sub(b, a);
      const dl = len(d) || 1;
      out = [(-d[1] / dl) * side, (d[0] / dl) * side];
      l = 1;
    }
    const via: [number, number] = [
      o.at[0] + (out[0] / l) * (o.r + margin) * 1.12,
      o.at[1] + (out[1] / l) * (o.r + margin) * 1.12,
    ];
    return [...leg(a, via, left - 1), via, ...leg(via, b, left - 1)];
  }
  return [from, ...leg(from, to, depth), to];
}

/** Builds a smooth Catmull-Rom `Way` through `points`, sampled at an even pace along arc length. */
export function makeWay(points: readonly GroundPoint[]): Way {
  const P: readonly GroundPoint[] = points.length > 2 ? points : [points[0]!, points[points.length - 1]!];
  const n = P.length - 1;
  const raw = (u: number): [number, number] => {
    const i = Math.min(n - 1, Math.floor(u * n));
    const t = u * n - i;
    const p0 = P[Math.max(0, i - 1)]!;
    const p1 = P[i]!;
    const p2 = P[i + 1]!;
    const p3 = P[Math.min(n, i + 2)]!;
    const f = (a: number, b: number, c: number, d: number): number =>
      0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  };
  const STEPS = 48;
  const marks = [0];
  let prev = raw(0);
  for (let i = 1; i <= STEPS; i++) {
    const p = raw(i / STEPS);
    marks.push(marks[i - 1]! + len(sub(p, prev)));
    prev = p;
  }
  const length = marks[STEPS] || 1e-6;
  const u = (k: number): number => {
    const want = Math.min(1, Math.max(0, k)) * length;
    let i = 1;
    while (i < STEPS && marks[i]! < want) i++;
    const span = marks[i]! - marks[i - 1]! || 1;
    return (i - 1 + (want - marks[i - 1]!) / span) / STEPS;
  };
  const at = (k: number): [number, number] => raw(u(k));
  return {
    length,
    at,
    ahead(k) {
      const a = at(Math.max(0, k - 0.01));
      const b = at(Math.min(1, k + 0.01));
      const d = sub(b, a);
      const l = len(d) || 1;
      return [d[0] / l, d[1] / l];
    },
  };
}
