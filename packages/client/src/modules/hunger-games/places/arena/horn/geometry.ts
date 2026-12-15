import * as THREE from "three";
import type { HornBuffer, HornPartName, HornVertex } from "./types.ts";

const MOUTH: readonly (readonly [number, number])[] = [[-0.5, 0], [0.5, 0], [0.4, 0.58], [0.08, 1], [-0.22, 0.92], [-0.46, 0.5]];
const ROUND = [240, 300, 0, 60, 120, 180] as const;
const SPINE: readonly (readonly [number, number, number])[] = [
  [-0.5, 0, 0], [-0.25, 0, 0], [0, 0, 0], [0.2, 0.03, -0.01], [0.36, 0.14, -0.02],
  [0.46, 0.32, -0.02], [0.5, 0.52, -0.01], [0.47, 0.72, 0], [0.38, 0.88, 0.01], [0.26, 0.97, 0.02],
];
const WIDTH = 0.5;
const HEIGHT = 0.36;
const GIRTH = 0.23;
const RINGS = 72;
const THROAT = 26;
const TILE = 0.42;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const buffer = (): HornBuffer => ({ pos: [], nor: [], uv: [], col: [] });

/** Converts an accumulated horn vertex buffer into a Three.js BufferGeometry. */
export function buildHornBufferGeometry(buf: HornBuffer): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(buf.nor), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(buf.uv), 2));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(buf.col), 3));
  return g;
}

/** 2D convex hull of `[x, z]` points in counterclockwise order. */
function outline(points: readonly (readonly [number, number])[]): [number, number][] {
  const p = points.map(([x, z]): [number, number] => [x, z]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly [number, number][]): [number, number][] => {
    const h: [number, number][] = [];
    for (const q of list) {
      while (h.length >= 2 && turn(h[h.length - 2] as [number, number], h[h.length - 1] as [number, number], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

/** Tessellated horn part buffers, key spine landmarks, and ground convex hull. */
export interface HornGeometryData {
  readonly parts: Record<HornPartName, HornBuffer>;
  readonly mouthCentre: THREE.Vector3;
  readonly tipCentre: THREE.Vector3;
  readonly lightOrigin: THREE.Vector3;
  readonly hull: [number, number][];
}

/** Builds the Cornucopia horn's marble bands, gold ridges, mouth frame, lining, and 2D hull. */
export function buildHornGeometry(twist: number, r: () => number): HornGeometryData {
  const line = new THREE.CatmullRomCurve3(SPINE.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, "centripetal");
  const cx = MOUTH.reduce((s, p) => s + p[0], 0) / 6;
  const cy = MOUTH.reduce((s, p) => s + p[1], 0) / 6;

  // Cross-sections from mouth to tip
  const flat: [number, number][][] = [];
  const centre: THREE.Vector3[] = [];
  const girth: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const s = i / RINGS;
    const g = Math.max((1 - s) ** 0.72, 0.004);
    const round = smooth(0, 0.35, s);
    const turn = twist * Math.PI * 2 * Math.max(0, (s - 0.04) / 0.96);
    const blade = 1 - 0.72 * smooth(0.5, 0.86, s);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const pts = MOUTH.map(([u, v], k): [number, number] => {
      const a = ((ROUND[k] as number) * Math.PI) / 180;
      const pu = ((u - cx) * WIDTH * (1 - round) + Math.cos(a) * GIRTH * round) * g;
      const pv = ((v - cy) * HEIGHT * (1 - round) + Math.sin(a) * GIRTH * round) * g;
      return [(pu * cos - pv * sin) * blade, pu * sin + pv * cos];
    });
    const p = line.getPointAt(s);
    p.y += -Math.min(...pts.map((q) => q[1]));
    flat.push(pts);
    centre.push(p);
    girth.push(g);
  }
  const ALONG = new THREE.Vector3(0, 0, 1);
  const ring: THREE.Vector3[][] = centre.map((c, i) => {
    const t = new THREE.Vector3().subVectors(centre[Math.min(i + 1, RINGS)] as THREE.Vector3, centre[Math.max(i - 1, 0)] as THREE.Vector3).normalize();
    const side = ALONG.clone().addScaledVector(t, -ALONG.dot(t)).normalize();
    const up = new THREE.Vector3().crossVectors(side, t);
    return (flat[i] as [number, number][]).map(([u, v]) => c.clone().addScaledVector(side, u).addScaledVector(up, v));
  });
  const run = [0];
  for (let i = 1; i <= RINGS; i++) run.push((run[i - 1] as number) + (centre[i] as THREE.Vector3).distanceTo(centre[i - 1] as THREE.Vector3));

  const parts: Record<HornPartName, HornBuffer> = { white: buffer(), dark: buffer(), gold: buffer(), lining: buffer() };
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  function tri(buf: HornBuffer, A: HornVertex, B: HornVertex, C: HornVertex, out: THREE.Vector3 | null = null): void {
    const g = _a.subVectors(B.p, A.p).cross(_b.subVectors(C.p, A.p)).clone();
    if (g.lengthSq() < 1e-20) return;
    const want = out ? g.dot(out) : g.dot(A.n as THREE.Vector3) + g.dot(B.n as THREE.Vector3) + g.dot(C.n as THREE.Vector3);
    const n = g.normalize().multiplyScalar(want < 0 ? -1 : 1);
    for (const v of want < 0 ? [A, C, B] : [A, B, C]) {
      const vn = v.n ?? n;
      const uv = v.uv ?? [0, 0];
      const c = v.c ?? [1, 1, 1];
      buf.pos.push(v.p.x, v.p.y, v.p.z);
      buf.nor.push(vn.x, vn.y, vn.z);
      buf.uv.push(uv[0], uv[1]);
      buf.col.push(c[0], c[1], c[2]);
    }
  }
  const quad = (buf: HornBuffer, A: HornVertex, B: HornVertex, C: HornVertex, D: HornVertex, out: THREE.Vector3 | null = null): void => {
    tri(buf, A, B, C, out);
    tri(buf, A, C, D, out);
  };

  // Body bands: alternating white and dark marble sunken between gold ridges
  const offsets: [number, number][] = Array.from({ length: 6 }, () => [r() * 7, r() * 7]);
  const across = (i: number, k: number) => {
    const ri = ring[i] as THREE.Vector3[];
    const A = ri[k] as THREE.Vector3;
    const B = ri[(k + 1) % 6] as THREE.Vector3;
    const lo = Math.max(i - 1, 0);
    const hi = Math.min(i + 1, RINGS);
    const rHi = ring[hi] as THREE.Vector3[];
    const rLo = ring[lo] as THREE.Vector3[];
    const along = new THREE.Vector3().addVectors(rHi[k] as THREE.Vector3, rHi[(k + 1) % 6] as THREE.Vector3).sub(rLo[k] as THREE.Vector3).sub(rLo[(k + 1) % 6] as THREE.Vector3);
    const width = A.distanceTo(B);
    const g = girth[i] as number;
    const n = new THREE.Vector3().subVectors(B, A).cross(along).normalize();
    if (n.dot(_a.addVectors(A, B).multiplyScalar(0.5).sub(centre[i] as THREE.Vector3)) < 0) n.negate();
    const band = Math.min(0.3, (0.028 * (0.4 + 0.6 * g)) / Math.max(width, 1e-6));
    const sink = 0.006 * (0.3 + 0.7 * g);
    const off = offsets[k] as [number, number];
    const runI = run[i] as number;
    const at = (t: number, down: number, uvAt: number): HornVertex => ({
      p: A.clone().lerp(B, t).addScaledVector(n, -down),
      n,
      uv: [(uvAt * width + off[0]) / TILE, (runI + off[1]) / TILE],
    });
    return { n, edge: [at(0, 0, 0), at(band, 0, band), at(1 - band, 0, 1 - band), at(1, 0, 1)] as const, stone: [at(band, sink, band), at(1 - band, sink, 1 - band)] as const };
  };
  for (let k = 0; k < 6; k++) {
    let here = across(0, k);
    for (let i = 0; i < RINGS; i++) {
      const next = across(i + 1, k);
      const out = here.n;
      quad(parts.gold, here.edge[0], here.edge[1], next.edge[1], next.edge[0]);
      quad(parts.gold, here.edge[2], here.edge[3], next.edge[3], next.edge[2]);
      quad(k % 2 ? parts.dark : parts.white, here.stone[0], here.stone[1], next.stone[1], next.stone[0]);
      const wall = (e: 1 | 2, s: 0 | 1): void =>
        quad(
          parts.gold,
          { p: here.edge[e].p },
          { p: here.stone[s].p },
          { p: next.stone[s].p },
          { p: next.edge[e].p },
          _b.subVectors(here.edge[s ? 1 : 2].p, here.edge[s ? 2 : 1].p).addScaledVector(out, 0.5).clone(),
        );
      wall(1, 0);
      wall(2, 1);
      here = next;
    }
  }

  // Gold mouth frame and recessed gold lining
  const foot = (i: number): THREE.Vector3 => {
    const c = centre[i] as THREE.Vector3;
    return new THREE.Vector3(c.x, 0, c.z);
  };
  const grown = (i: number, k: number, by: number, about = foot(i)): THREE.Vector3 =>
    about.clone().add(((ring[i] as THREE.Vector3[])[k] as THREE.Vector3).clone().sub(about).multiplyScalar(by));
  const FRONT = new THREE.Vector3(-1, 0, 0);
  const JOIN = 3;
  const r0 = ring[0] as THREE.Vector3[];
  const rJoin = ring[JOIN] as THREE.Vector3[];
  const c0 = centre[0] as THREE.Vector3;
  const cThroat = centre[THROAT] as THREE.Vector3;
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6;
    const lip = (i: number, kk: number, by: number, dx: number): HornVertex => ({ p: grown(i, kk, by).add(new THREE.Vector3(dx, 0, 0)) });
    const hole = (kk: number, dx: number): HornVertex => ({ p: grown(0, kk, 0.8, c0).add(new THREE.Vector3(dx, 0, 0)) });
    const outward = _a.addVectors(r0[k] as THREE.Vector3, r0[j] as THREE.Vector3).multiplyScalar(0.5).sub(c0).clone();
    quad(parts.gold, lip(0, k, 1.07, -0.022), lip(0, j, 1.07, -0.022), hole(j, -0.006), hole(k, -0.006), FRONT);
    quad(parts.gold, lip(0, k, 1.07, -0.022), lip(0, j, 1.07, -0.022), lip(JOIN, j, 1.07, 0), lip(JOIN, k, 1.07, 0), outward);
    quad(parts.gold, lip(JOIN, k, 1.07, 0), lip(JOIN, j, 1.07, 0), { p: rJoin[j] as THREE.Vector3 }, { p: rJoin[k] as THREE.Vector3 }, new THREE.Vector3(1, 0, 0));
    for (let i = 0; i < THROAT; i++) {
      const deep = (ii: number): [number, number, number] => {
        const c = 1 - 0.55 * (ii / THROAT);
        return [c, c, c];
      };
      const inner = (ii: number, kk: number): HornVertex => ({
        p: ii === 0 ? hole(kk, -0.006).p : grown(ii, kk, 0.8, centre[ii] as THREE.Vector3),
        c: deep(ii),
      });
      const ri = ring[i] as THREE.Vector3[];
      const toward = _b.addVectors(centre[i] as THREE.Vector3, centre[i + 1] as THREE.Vector3).multiplyScalar(0.5).sub(_a.addVectors(ri[k] as THREE.Vector3, ri[j] as THREE.Vector3).multiplyScalar(0.5)).clone();
      quad(parts.lining, inner(i, k), inner(i, j), inner(i + 1, j), inner(i + 1, k), toward);
    }
    const end: [number, number, number] = [0.45, 0.45, 0.45];
    tri(parts.lining, { p: cThroat.clone(), c: end }, { p: grown(THROAT, k, 0.8, cThroat), c: end }, { p: grown(THROAT, j, 0.8, cThroat), c: end }, FRONT);
  }

  const hull = outline(Object.values(parts).flatMap((buf) => {
    const p: [number, number][] = [];
    for (let i = 0; i < buf.pos.length; i += 3) p.push([buf.pos[i] as number, buf.pos[i + 2] as number]);
    return p;
  }));

  return {
    parts,
    mouthCentre: c0,
    tipCentre: centre[RINGS] as THREE.Vector3,
    lightOrigin: centre[Math.round(THROAT * 0.8)] as THREE.Vector3,
    hull,
  };
}
