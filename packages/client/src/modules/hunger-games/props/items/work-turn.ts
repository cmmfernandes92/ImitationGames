import * as THREE from "three";
import { painter, V, type Corner, type Paint, type Point2, type TurnPaint, type Work } from "./work-core.ts";

/**
 * Lathe-turned profile and axial placement helpers (`turn`, `stack`, `along`, `rod`, `planar`) for Capitol-issue items.
 */

const TAU = Math.PI * 2;

/** Turns a 2D profile `[[radius, y], …]` around `+y` (smoothly shaded with `crease`, or faceted flat polygons). */
export function turn(
  W: Work,
  profile: readonly Point2[],
  paint: TurnPaint,
  { sides = 32, smooth = true, matrix = null, crease = 0.5, phase = 0.5 }: { readonly sides?: number; readonly smooth?: boolean; readonly matrix?: THREE.Matrix4 | null; readonly crease?: number; readonly phase?: number } = {},
): void {
  const color = painter(paint);
  const n = profile.length;
  const place = (p: THREE.Vector3): THREE.Vector3 => (matrix ? p.applyMatrix4(matrix) : p);
  const point = (r: number, y: number, a: number): THREE.Vector3 => place(V(Math.sin(a) * r, y, Math.cos(a) * r));
  if (!smooth) {
    for (let i = 0; i < n - 1; i++) {
      const [r0, y0] = profile[i] as Point2;
      const [r1, y1] = profile[i + 1] as Point2;
      const l = Math.hypot(r1 - r0, y1 - y0);
      if ((r0 === 0 && r1 === 0) || l < 1e-9) continue;
      const out: [number, number] = [(y1 - y0) / l, -(r1 - r0) / l];
      for (let j = 0; j < sides; j++) {
        const a = ((j + phase) / sides) * TAU;
        const b = ((j + 1 + phase) / sides) * TAU;
        const m = (a + b) / 2;
        const ring: THREE.Vector3[] = [];
        if (r0) ring.push(point(r0, y0, a), point(r0, y0, b));
        if (r1) ring.push(point(r1, y1, b), point(r1, y1, a));
        if (!r0) ring.unshift(place(V(0, y0, 0)));
        if (!r1) ring.push(place(V(0, y1, 0)));
        const mid = (r0 + r1) / 2;
        const behind = point(mid - out[0], (y0 + y1) / 2 - out[1], m);
        W.poly(ring, color(i, j), behind);
      }
    }
    return;
  }
  const run: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = profile[i] as Point2;
    const p1 = profile[i + 1] as Point2;
    const dr = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const l = Math.hypot(dr, dy) || 1;
    run.push([dy / l, -dr / l]);
  }
  const cos = Math.cos(crease);
  const normalAt = (i: number, band: number): [number, number] => {
    const other = band === i ? i - 1 : i;
    if (other < 0 || other >= n - 1) return run[band] as [number, number];
    const a = run[band] as [number, number];
    const b = run[other] as [number, number];
    if (a[0] * b[0] + a[1] * b[1] < cos) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const length = [0];
  for (let i = 1; i < n; i++) {
    const p0 = profile[i - 1] as Point2;
    const p1 = profile[i] as Point2;
    length.push((length[i - 1] as number) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
  }
  const rot = matrix ? new THREE.Matrix3().setFromMatrix4(matrix) : null;
  for (let i = 0; i < n - 1; i++) {
    const P = W.read(color(i));
    const [r0, y0] = profile[i] as Point2;
    const [r1, y1] = profile[i + 1] as Point2;
    const n0 = normalAt(i, i);
    const n1 = normalAt(i + 1, i);
    const girth = Math.max(r0, r1);
    const off: [number, number] = [W.r() * 7, W.r() * 7];
    const corner = (r: number, y: number, nn: [number, number], s: number, a: number): Corner => {
      const normal = V(Math.sin(a) * nn[0], nn[1], Math.cos(a) * nn[0]);
      if (rot) normal.applyMatrix3(rot).normalize();
      return { p: point(r, y, a), n: normal, uv: [(a * girth) / W.tile + off[0], s / W.tile + off[1]] };
    };
    const l0 = length[i] as number;
    const l1 = length[i + 1] as number;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU;
      const b = ((j + 1) / sides) * TAU;
      W.quad(P.mat, corner(r0, y0, n0, l0, a), corner(r0, y0, n0, l0, b), corner(r1, y1, n1, l1, b), corner(r1, y1, n1, l1, a), P.tone);
    }
  }
}

/** Cylinder or frustum section `[paint, length, r0, r1?]` for `stack`. */
export type StackSection = readonly [Paint, number, number] | readonly [Paint, number, number, number];

/** Builds a turned stack of coaxial cylinders/frustums up `+y`, returning the total height. */
export function stack(
  W: Work,
  sections: readonly StackSection[],
  { open = null, ...options }: { readonly open?: "start" | "end" | "both" | null; readonly sides?: number; readonly smooth?: boolean; readonly matrix?: THREE.Matrix4 | null; readonly crease?: number; readonly phase?: number } = {},
): number {
  const profile: [number, number][] = [];
  const paints: Paint[] = [];
  let y = 0;
  const add = (r: number, yy: number, paint: Paint): void => {
    const last = profile[profile.length - 1];
    if (last && Math.abs(last[0] - r) < 1e-9 && Math.abs(last[1] - yy) < 1e-9) return;
    if (last) paints.push(paint);
    profile.push([r, yy]);
  };
  sections.forEach((sec, i) => {
    const [paint, length, r0] = sec;
    const r1 = sec[3] ?? r0;
    const before = sections[i - 1];
    if (!before) {
      if (open !== "start" && open !== "both") profile.push([0, 0]);
      add(r0, 0, paint);
    } else {
      const was = before[3] ?? before[2];
      add(r0, y, was > r0 ? before[0] : paint);
    }
    y += length;
    add(r1, y, paint);
  });
  const lastSec = sections[sections.length - 1];
  if (lastSec && open !== "end" && open !== "both") add(0, y, lastSec[0]);
  turn(W, profile, (i) => paints[i] as Paint, options);
  return y;
}

/** Transform matrix standing an object built along `+y` at `at`, pointing along `dir` with axial twist `spin`. */
export function along(at: THREE.Vector3, dir: THREE.Vector3, spin = 0): THREE.Matrix4 {
  return new THREE.Matrix4()
    .compose(at, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()), V(1, 1, 1))
    .multiply(new THREE.Matrix4().makeRotationY(spin));
}

/** Turned circular rod from `a` to `b`, optionally tapering to `end`. */
export function rod(
  W: Work,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  paint: Paint,
  { sides = 10, end = radius, smooth = true }: { readonly sides?: number; readonly end?: number; readonly smooth?: boolean } = {},
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  turn(W, [[0, 0], [radius, 0], [end, length], [0, length]], paint, { sides, smooth, matrix: along(a, dir) });
}

/** Projects `rest` along `z` onto the plane passing through `a`, `b`, and `c`. */
export function planar(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ...rest: THREE.Vector3[]): THREE.Vector3[] {
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  return rest.map((p) => V(p.x, p.y, a.z - (n.x * (p.x - a.x) + n.y * (p.y - a.y)) / n.z));
}
