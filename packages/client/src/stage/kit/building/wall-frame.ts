import * as THREE from "three";
import type { Builder, Point, Triple } from "../builder.ts";

/**
 * Local coordinate frames for building on upright walls or architectural faces: `(u, y, d)` along the face, up,
 * and outward toward the viewer, delegating geometry to a `Builder` and recording glowing light strips.
 */

export interface FrameLamp {
  readonly material: string;
  readonly a: Triple;
  readonly b: Triple;
  readonly width: number;
  readonly length: number;
  readonly facing: Triple;
  /** Whether this lamp also contributes direct strip lighting. */
  readonly lights: boolean;
  /** Transform mapping a unit box to the lamp bar in world space. */
  readonly basis: THREE.Matrix4;
}

export interface WallFrame {
  /** Local `(u, y, d)` to world `[x, y, z]` (metres). */
  at(u: number, y: number, d: number): Triple;
  /** Local direction `(along, up, out)` to world direction `[x, y, z]`. */
  dir(along: number, up: number, out: number): Triple;
  /** Squared stone/trim block spanning `[u0, u1] × [y0, y1] × [d0, d1]`. */
  block(material: string, us: readonly [number, number], ys: readonly [number, number], ds: readonly [number, number], round?: number): void;
  /** Stacked `n` courses of blocks across `[y0, y1]`. */
  courses(material: string, us: readonly [number, number], ys: readonly [number, number], ds: readonly [number, number], n: number): void;
  /** Extruded flat convex sheet in `(u, y)` from depth `d0` to `d1`. */
  sheet(material: string, pts: readonly Point[], d0: number, d1: number): void;
  /** Single planar convex face through local `(u, y, d)` points oriented toward `toward`. */
  face(material: string, pts: readonly Triple[], toward?: Triple): void;
  /** Flat bar of light between two local `(u, y, d)` points. */
  lamp(material: string, a: Triple, c: Triple, width: number, facing: Triple, lights?: boolean): void;
}

export interface Frames {
  /** Flat bar of light between two world points, `width` across, oriented toward `facing`. */
  lamp(material: string, a: Triple, c: Triple, width: number, facing: Triple, lights?: boolean): void;
  /** Creates a local `(u, y, d)` frame on an upright face at `origin` running along `along` with outward `normal`. */
  wall(origin: Point, along: Point, normal: Point): WallFrame;
}

/** Creates wall and lamp frame builders over `b` using materials looked up by name in `M`. */
export function makeFrames(
  b: Builder,
  M: Readonly<Record<string, THREE.Material>>,
  { lamps = [] }: { lamps?: FrameLamp[] } = {},
): Frames {
  const matOf = (name: string): THREE.Material => {
    const m = M[name];
    if (!m) throw new Error(`wall-frame: unknown material "${name}"`);
    return m;
  };

  const lamp = (material: string, a: Triple, c: Triple, width: number, facing: Triple, lights = true): void => {
    const A = new THREE.Vector3(a[0], a[1], a[2]);
    const C = new THREE.Vector3(c[0], c[1], c[2]);
    const y = C.clone().sub(A);
    const length = y.length();
    y.divideScalar(length);
    const f = new THREE.Vector3(facing[0], facing[1], facing[2]);
    const z = f.clone().addScaledVector(y, -y.dot(f)).normalize();
    const x = y.clone().cross(z);
    const basis = new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.clone().add(C).multiplyScalar(0.5));
    b.add(matOf(material), new THREE.BoxGeometry(width, length, 0.016).applyMatrix4(basis), { uv: false });
    lamps.push({ material, a, b: c, width, length, facing, lights, basis });
  };

  const wall = (origin: Point, along: Point, normal: Point): WallFrame => {
    const at = (u: number, y: number, d: number): Triple => [origin[0] + along[0] * u + normal[0] * d, y, origin[1] + along[1] * u + normal[1] * d];
    const dir = (fu: number, fy: number, fd: number): Triple => [along[0] * fu + normal[0] * fd, fy, along[1] * fu + normal[1] * fd];
    const turn = Math.atan2(-along[1], along[0]);
    const outward = new THREE.Vector3(normal[0], 0, normal[1]);
    const W: WallFrame = {
      at,
      dir,
      block(material, [u0, u1], [y0, y1], [d0, d1], round = 0.014) {
        b.block(matOf(material), [u1 - u0 - 0.006, y1 - y0 - 0.006, d1 - d0], at((u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2), { ry: turn, round, skew: 0 });
      },
      courses(material, us, [y0, y1], ds, n) {
        const h = (y1 - y0) / n;
        for (let i = 0; i < n; i++) W.block(material, us, [y0 + h * i, y0 + h * (i + 1)], ds);
      },
      sheet(material, pts, d0, d1) {
        const pos: number[] = [];
        const nor: number[] = [];
        const P3 = (u: number, y: number, d: number): THREE.Vector3 => {
          const p = at(u, y, d);
          return new THREE.Vector3(p[0], p[1], p[2]);
        };
        const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, want: THREE.Vector3): void => {
          const n = q.clone().sub(p).cross(r.clone().sub(p)).normalize();
          const flip = n.dot(want) < 0;
          if (flip) n.negate();
          for (const v of flip ? [p, r, q] : [p, q, r]) {
            pos.push(v.x, v.y, v.z);
            nor.push(n.x, n.y, n.z);
          }
        };
        for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts.map(([u, y]) => new THREE.Vector2(u, y)), [])) {
          const pi = pts[i as number] as Point;
          const pj = pts[j as number] as Point;
          const pk = pts[k as number] as Point;
          tri(P3(pi[0], pi[1], d1), P3(pj[0], pj[1], d1), P3(pk[0], pk[1], d1), outward);
        }
        const cu = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const mid = P3(cu, cy, 0);
        for (let i = 0; i < pts.length; i++) {
          const [u0, y0] = pts[i] as Point;
          const [u1, y1] = pts[(i + 1) % pts.length] as Point;
          const out = P3((u0 + u1) / 2, (y0 + y1) / 2, 0).sub(mid);
          const A = P3(u0, y0, d0);
          const Bq = P3(u1, y1, d0);
          const C = P3(u1, y1, d1);
          const D = P3(u0, y0, d1);
          tri(A, Bq, C, out);
          tri(A, C, D, out);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
        b.add(matOf(material), g, { tone: b.tone() });
      },
      face(material, pts, toward = [0, 0, 1]) {
        const P = pts.map((p) => {
          const w = at(p[0], p[1], p[2]);
          return new THREE.Vector3(w[0], w[1], w[2]);
        });
        const p0 = P[0] as THREE.Vector3;
        const p1 = P[1] as THREE.Vector3;
        const p2 = P[2] as THREE.Vector3;
        const td = dir(toward[0], toward[1], toward[2]);
        const n = p1.clone().sub(p0).cross(p2.clone().sub(p0)).normalize();
        const flip = n.dot(new THREE.Vector3(td[0], td[1], td[2])) < 0;
        if (flip) n.negate();
        const pos: number[] = [];
        const nor: number[] = [];
        for (let i = 1; i < P.length - 1; i++) {
          const pi = P[i] as THREE.Vector3;
          const pj = P[i + 1] as THREE.Vector3;
          for (const v of flip ? [p0, pj, pi] : [p0, pi, pj]) {
            pos.push(v.x, v.y, v.z);
            nor.push(n.x, n.y, n.z);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
        b.add(matOf(material), g, { tone: b.tone() });
      },
      lamp(material, a, c, width, facing, lights = true) {
        lamp(material, at(a[0], a[1], a[2]), at(c[0], c[1], c[2]), width, dir(facing[0], facing[1], facing[2]), lights);
      },
    };
    return W;
  };

  return { lamp, wall };
}
