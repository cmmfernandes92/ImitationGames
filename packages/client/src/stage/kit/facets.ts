import * as THREE from "three";
import { metreUVs } from "./builder.ts";
import { range, type Random } from "./rng.ts";
import { hammered } from "./textures.ts";

/* ------------------------------------------------------------------ *
 * Facets: props made of flat hammered plates.
 *
 * The props share one way of being made: flat polygons gathered into
 * one geometry, a colour per polygon with each a shade off its
 * neighbours, and a hammered surface over all of it. Nothing here is a
 * model file: a prop is a list of points and the plates between them.
 *
 * Props are authored in their own "design units" and scaled once at the
 * end, so a material's `tile` (the size of one tile of hammer marks) is
 * in those units.
 * ------------------------------------------------------------------ */

export const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A colour, or a colour for band `i`, side `j` of a swept or turned solid. */
export type Paint = THREE.Color | ((i: number, j: number) => THREE.Color);
const painter = (paint: Paint) => (typeof paint === "function" ? paint : () => paint);

export class Facets {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  readonly r: Random;
  /** How much lighter a plate's edges are than its middle (0: one flat colour per plate). */
  wear: number;

  constructor(r: Random, { wear = 0 }: { wear?: number } = {}) {
    this.r = r;
    this.wear = wear;
  }

  /**
   * One triangle with a colour per corner, wound to face away from `inside` (`flip`: toward it).
   * The building block: poly() and the makers use it; call it for a gradient poly() cannot give.
   */
  tri(a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cb: THREE.Color, cd: THREE.Color, inside: THREE.Vector3, flip = false): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
    const mid = new THREE.Vector3().add(a).add(b).add(d).divideScalar(3);
    if (n.dot(mid.sub(inside)) < 0 !== flip) {
      [b, d] = [d, b];
      [cb, cd] = [cd, cb];
    }
    for (const [p, c] of [[a, ca], [b, cb], [d, cd]] as const) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(c.r, c.g, c.b);
    }
  }

  /**
   * A flat convex polygon, wound to face away from `inside`. `tone`: how far its shade may stray.
   * `flip`: face toward `inside` instead (the inside of a bowl).
   * With `wear`, its middle is a shade darker and a band round its edge lightens toward the edge, as worn plate does.
   */
  poly(points: readonly THREE.Vector3[], color: THREE.Color, inside: THREE.Vector3, tone = 0.1, flip = false): void {
    const k = 1 + range(this.r, -tone, tone * 0.6);
    const base = color.clone().multiplyScalar(k), n = points.length;
    const at = (i: number) => points[i % n] as THREE.Vector3;
    if (!this.wear) {
      for (let i = 1; i < n - 1; i++) this.tri(at(0), at(i), at(i + 1), base, base, base, inside, flip);
      return;
    }
    const centre = points.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(n);
    const inner = points.map((p) => p.clone().lerp(centre, 0.2));
    const inn = (i: number) => inner[i % n] as THREE.Vector3;
    const dark = base.clone().multiplyScalar(1 - this.wear * 0.5), light = base.clone().multiplyScalar(1 + this.wear);
    for (let i = 0; i < n; i++) {
      this.tri(centre, inn(i), inn(i + 1), dark, dark, dark, inside, flip);
      this.tri(inn(i), at(i), at(i + 1), dark, light, light, inside, flip);
      this.tri(inn(i), at(i + 1), inn(i + 1), dark, light, dark, inside, flip);
    }
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.computeVertexNormals(); // not indexed: one normal per face
    return metreUVs(g);
  }
}

/** `sides` points round the vertical axis at radius `radius`, height `y`. With `phase` 0.5 a flat face looks along +z. */
export function ring(radius: number, y: number, sides: number, phase = 0.5, matrix: THREE.Matrix4 | null = null): THREE.Vector3[] {
  return Array.from({ length: sides }, (_, j) => {
    const a = ((j + phase) / sides) * Math.PI * 2;
    const p = V(Math.sin(a) * radius, y, Math.cos(a) * radius);
    return matrix ? p.applyMatrix4(matrix) : p;
  });
}

/**
 * A faceted solid of revolution: `profile` is [[radius, y], …] from one end to the other, and each pair of
 * neighbours becomes a band of `sides` flat plates (a radius of 0 closes the end to a point).
 * `paint`: a colour, or (band, side) → colour. `matrix`: where to stand it. `inward`: the plates face the axis.
 */
export function lathe(
  F: Facets,
  profile: readonly (readonly [number, number])[],
  sides: number,
  paint: Paint,
  { phase = 0.5, matrix = null, inward = false, tone = 0.1 }: { phase?: number; matrix?: THREE.Matrix4 | null; inward?: boolean; tone?: number } = {},
): void {
  const color = painter(paint);
  const rings = profile.map(([radius, y]) => (radius === 0 ? null : ring(radius, y, sides, phase, matrix)));
  const onAxis = (y: number) => {
    const p = V(0, y, 0);
    return matrix ? p.applyMatrix4(matrix) : p;
  };
  const meanY = profile.reduce((sum, p) => sum + p[1], 0) / profile.length;
  for (let i = 0; i < profile.length - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    const y0 = (profile[i] as readonly [number, number])[1], y1 = (profile[i + 1] as readonly [number, number])[1];
    // a flat cap's own middle is on the axis at its height, which says nothing: aim from the middle of the solid
    const inside = onAxis(y0 === y1 ? meanY : (y0 + y1) / 2);
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (a && b) F.poly([a[j], a[k], b[k], b[j]] as THREE.Vector3[], color(i, j), inside, tone, inward);
      else if (a) F.poly([a[j], a[k], onAxis(y1)] as THREE.Vector3[], color(i, j), inside, tone, inward);
      else if (b) F.poly([onAxis(y0), b[k], b[j]] as THREE.Vector3[], color(i, j), inside, tone, inward);
    }
  }
}

/** A square bar from `a` to `b`, `width` across. */
export function bar(F: Facets, a: THREE.Vector3, b: THREE.Vector3, width: number, paint: Paint, { sides = 4, tone = 0.1 }: { sides?: number; tone?: number } = {}): void {
  const axis = new THREE.Vector3().subVectors(b, a), length = axis.length();
  const matrix = new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis.normalize()), V(1, 1, 1));
  const h = width / 2 / Math.cos(Math.PI / sides);
  lathe(F, [[0, 0], [h, 0], [h, length], [0, length]], sides, paint, { matrix, tone });
}

/**
 * Hammered metal or stone: the dimples as relief, and the same dimples darkening the colour a little where the
 * hammer fell. The colour comes from the vertices (the map's flat grey is 0.5: the material makes up for it).
 */
export function hammeredMaterial(
  name: string,
  { tile = 0.17, seed = 5, metal = 0.6, rough = 0.6, bump = 2.2, side = THREE.FrontSide }: { tile?: number; seed?: number; metal?: number; rough?: number; bump?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  const tex = hammered({ seed });
  tex.repeat.set(1 / tile, 1 / tile);
  return new THREE.MeshStandardMaterial({
    name, vertexColors: true, color: new THREE.Color(2, 2, 2), map: tex, metalness: metal, roughness: rough, bumpMap: tex, bumpScale: bump, flatShading: true, side,
  });
}

/**
 * A squared beam from `a` to `b`: `width` across and `height` along `up` (as near as the beam's line allows).
 * `end`: [width, height] at `b`, for a taper.
 */
export function beam(
  F: Facets,
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  height: number,
  paint: Paint,
  { up = V(0, 1, 0), end = null, tone = 0.1 }: { up?: THREE.Vector3; end?: readonly [number, number] | null; tone?: number } = {},
): void {
  const axis = new THREE.Vector3().subVectors(b, a).normalize();
  const side = new THREE.Vector3().crossVectors(axis, up).normalize(), rise = new THREE.Vector3().crossVectors(side, axis);
  const [w2, h2] = end ?? [width, height];
  const corners = (p: THREE.Vector3, w: number, h: number) =>
    ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => p.clone().addScaledVector(side, (i * w) / 2).addScaledVector(rise, (j * h) / 2));
  sweep(F, [corners(a, width, height), corners(b, w2, h2)], paint, { tone });
}

/** A flat convex outline [[x, y], …] given thickness, from z = `z0` to `z1`; `matrix` stands it somewhere else. */
export function slab(F: Facets, outline: readonly (readonly [number, number])[], z0: number, z1: number, paint: Paint, { matrix = null, tone = 0.1 }: { matrix?: THREE.Matrix4 | null; tone?: number } = {}): void {
  const at = (z: number) =>
    outline.map(([x, y]) => {
      const p = V(x, y, z);
      return matrix ? p.applyMatrix4(matrix) : p;
    });
  sweep(F, [at(z0), at(z1)], paint, { tone });
}

/**
 * Plates between each ring of points and the next (every ring the same number of points, each a flat convex
 * outline), and a cap on either end. A bent bar, a tapering limb, any prism.
 */
export function sweep(F: Facets, rings: readonly (readonly THREE.Vector3[])[], paint: Paint, { caps = true, tone = 0.1 }: { caps?: boolean; tone?: number } = {}): void {
  const color = painter(paint);
  const middle = (ring: readonly THREE.Vector3[]) => ring.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(ring.length);
  const mids = rings.map(middle);
  const ringAt = (i: number) => rings[i] as readonly THREE.Vector3[], midAt = (i: number) => mids[i] as THREE.Vector3;
  const n = ringAt(0).length;
  for (let i = 0; i < rings.length - 1; i++) {
    const inside = midAt(i).clone().lerp(midAt(i + 1), 0.5);
    const a = ringAt(i), b = ringAt(i + 1);
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      F.poly([a[j], a[k], b[k], b[j]] as THREE.Vector3[], color(i, j), inside, tone);
    }
  }
  if (caps) {
    F.poly(ringAt(0), color(0, 0), midAt(1), tone);
    F.poly(ringAt(rings.length - 1), color(rings.length - 2, 0), midAt(rings.length - 2), tone);
  }
}

/** What every prop maker returns. */
export interface Prop {
  readonly group: THREE.Group;
  /** Its size in metres, once scaled. */
  readonly size: THREE.Vector3;
  /** How it is placed: on a surface under its middle, or on a wall's face behind its middle (+z out of the wall). */
  readonly mount: "table" | "wall";
  update?(dt: number): void;
  dispose(): void;
}

/**
 * Finishes a prop: `body` (built in design units, `height` of them tall or long) scaled so that measure is
 * `size` metres. `disposables`: its materials.
 */
export function finishProp(name: string, body: THREE.Object3D, height: number, size: number, disposables: readonly THREE.Material[], mount: Prop["mount"] = "table"): Prop {
  const group = new THREE.Group();
  group.name = name;
  body.scale.setScalar(size / height);
  group.add(body);
  body.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o.material as THREE.Material).transparent) o.castShadow = o.receiveShadow = true;
  });
  return {
    group,
    mount,
    size: new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()),
    dispose() {
      body.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      for (const d of disposables) {
        const m = d as THREE.MeshStandardMaterial;
        for (const t of [m.map, m.bumpMap]) t?.dispose();
        d.dispose();
      }
    },
  };
}
